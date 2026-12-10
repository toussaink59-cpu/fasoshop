import { sameOrigin } from "@/lib/csrf";
import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { requireBuyer } from "@/lib/authHelpers";
import { rateLimit } from "@/lib/rate-limit";

// POST /api/orders/:id/report-issue — signalement acheteur après remise.
export async function POST(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  let user;
  try {
    user = await requireBuyer();
  } catch (err) {
    return Response.json({ error: err.message }, { status: err.status || 401 });
  }

  const allowed = await rateLimit(`order:report-issue:user:${user.id}`, { limit: 5, windowMs: 60_000 });
  if (!allowed) return Response.json({ error: "Trop de signalements. Réessayez dans une minute." }, { status: 429 });

  const { id: orderId } = await params;
  const body = await request.json().catch(() => null);
  const shopId = Number(body?.shopId);
  const reason = typeof body?.reason === "string" ? body.reason.replace(/[<>\x00-\x1F]/g, " ").trim() : "";

  if (!Number.isSafeInteger(shopId) || shopId <= 0) {
    return Response.json({ error: "Boutique invalide." }, { status: 400 });
  }
  if (reason.length < 10 || reason.length > 1500) {
    return Response.json({ error: "Décrivez le problème en 10 à 1 500 caractères." }, { status: 400 });
  }

  try {
    const result = await sql.begin(async (tx) => {
      const [order] = await tx`
        SELECT id, buyer_id, payment_method, payment_status, status
        FROM orders
        WHERE id = ${orderId}
        FOR UPDATE
      `;
      if (!order) return { error: "Commande introuvable.", status: 404 };
      if (String(order.buyer_id) !== String(user.id)) return { error: "Accès refusé.", status: 403 };
      if (order.status === "cancelled") return { error: "Une commande annulée ne peut pas faire l'objet de ce signalement.", status: 409 };

      const [ledger] = await tx`
        SELECT l.id, l.delivery_status, l.payout_status, l.auto_release_at
        FROM shop_commission_ledger l
        JOIN order_items oi ON oi.order_id = l.order_id
        JOIN products p ON p.id = oi.product_id AND p.shop_id = l.shop_id
        WHERE l.order_id = ${orderId} AND l.shop_id = ${shopId}
        LIMIT 1
        FOR UPDATE OF l
      `;
      if (!ledger) return { error: "Cette boutique ne fait pas partie de la commande.", status: 403 };
      if (!["shipped", "delivered"].includes(ledger.delivery_status)) {
        return { error: "Vous pourrez signaler un problème après la notification de remise.", status: 409 };
      }
      if (order.payment_method === "mobile_money" && order.payment_status !== "paid") {
        return { error: "Le paiement de cette commande n'est pas confirmé.", status: 409 };
      }

      const [dispute] = await tx`
        INSERT INTO order_disputes (order_id, shop_id, buyer_id, reason, status)
        VALUES (${orderId}, ${shopId}, ${user.id}, ${reason}, 'open')
        ON CONFLICT DO NOTHING
        RETURNING id, status, created_at
      `;
      if (!dispute) return { error: "Un signalement est déjà ouvert pour cette boutique et cette commande.", status: 409 };

      await tx`UPDATE orders SET dispute_open = TRUE WHERE id = ${orderId}`;
      await tx`
        UPDATE shop_commission_ledger
        SET issue_reported_at = COALESCE(issue_reported_at, NOW())
        WHERE id = ${ledger.id}
      `;
      await tx`
        INSERT INTO order_status_history
          (order_id, shop_id, from_status, to_status, actor_id, actor_role, reason, metadata)
        VALUES (${orderId}, ${shopId}, ${ledger.delivery_status}, ${ledger.delivery_status},
                ${user.id}, 'buyer', 'buyer_issue_reported',
                ${JSON.stringify({ disputeId: dispute.id })}::jsonb)
      `;
      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id)
        VALUES (${user.id}, 'buyer_report_issue', 'order', ${orderId})
      `;
      return {
        ok: true,
        disputeId: Number(dispute.id),
        payoutHeld: ledger.payout_status === "held",
        autoReleaseAt: ledger.auto_release_at,
        orderId: Number(orderId),
        shopId,
        reason,
      };
    });

    if (result.error) return Response.json({ error: result.error }, { status: result.status });

    const admins = await sql`SELECT id FROM users WHERE role = 'admin' AND status <> 'suspended'`;
    for (const admin of admins) {
      await createNotification({
        userId: admin.id,
        type: "order_dispute",
        title: `Signalement acheteur — commande #${result.orderId}`,
        body: `Un acheteur a signalé un problème : ${result.reason.slice(0, 180)}`,
        link: "/admin/disputes",
        data: { disputeId: result.disputeId, orderId: result.orderId, shopId: result.shopId },
      });
    }

    return Response.json({
      ok: true,
      disputeId: result.disputeId,
      payoutHeld: result.payoutHeld,
      autoReleaseAt: result.autoReleaseAt,
      message: result.payoutHeld
        ? "Signalement transmis. Le reversement reste bloqué pendant l'examen."
        : "Signalement transmis à l'administration. Le reversement avait déjà été libéré ; vos droits légaux restent applicables.",
    });
  } catch (err) {
    console.error("[orders/report-issue]", err);
    return Response.json({ error: "Impossible d'enregistrer le signalement." }, { status: 500 });
  }
}
