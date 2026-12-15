import { sameOrigin } from "@/lib/csrf";
import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { requireBuyer } from "@/lib/authHelpers";
import { rateLimit } from "@/lib/rate-limit";
import { isReturnRequestType } from "@/lib/returns/return-request-rules.mjs";

// Demande acheteur distincte d'un signalement de litige.
// Cette route n'effectue aucun remboursement ni transfert Mobile Money.
export async function POST(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  let user;
  try { user = await requireBuyer(); }
  catch (err) { return Response.json({ error: err.message }, { status: err.status || 401 }); }
  if (!(await rateLimit(`order:return-request:user:${user.id}`, { limit: 5, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop de demandes. Réessayez dans une minute." }, { status: 429 });
  }

  const { id: orderId } = await params;
  const body = await request.json().catch(() => null);
  const shopId = Number(body?.shopId), requestType = body?.requestType;
  const reason = typeof body?.reason === "string" ? body.reason.replace(/[<>\x00-\x1F]/g, " ").trim() : "";
  if (!Number.isSafeInteger(shopId) || shopId <= 0) return Response.json({ error: "Boutique invalide." }, { status: 400 });
  if (!isReturnRequestType(requestType)) return Response.json({ error: "Type de demande invalide." }, { status: 400 });
  if (reason.length < 10 || reason.length > 1500) return Response.json({ error: "Expliquez votre demande en 10 à 1 500 caractères." }, { status: 400 });

  try {
    const result = await sql.begin(async (tx) => {
      const [order] = await tx`SELECT id, buyer_id, status, payment_method, payment_status FROM orders WHERE id = ${orderId} FOR UPDATE`;
      if (!order) return { error: "Commande introuvable.", status: 404 };
      if (String(order.buyer_id) !== String(user.id)) return { error: "Accès refusé.", status: 403 };
      if (order.status === "cancelled") return { error: "Une commande annulée ne peut pas faire l'objet d'un retour.", status: 409 };

      const [ledger] = await tx`
        SELECT l.id, l.delivery_status, l.payout_status, l.handover_notified_at
        FROM shop_commission_ledger l
        JOIN order_items oi ON oi.order_id = l.order_id
        JOIN products p ON p.id = oi.product_id AND p.shop_id = l.shop_id
        WHERE l.order_id = ${orderId} AND l.shop_id = ${shopId}
        LIMIT 1 FOR UPDATE OF l
      `;
      if (!ledger) return { error: "Cette boutique ne fait pas partie de la commande.", status: 403 };
      if (!["shipped", "delivered"].includes(ledger.delivery_status) || !ledger.handover_notified_at) {
        return { error: "La demande sera disponible après la notification de remise envoyée par Kimoxa.", status: 409 };
      }
      if (order.payment_method === "mobile_money" && order.payment_status !== "paid") {
        return { error: "Le paiement de cette commande n'est pas confirmé.", status: 409 };
      }

      const [created] = await tx`
        INSERT INTO order_return_requests (order_id, shop_id, buyer_id, request_type, reason, handover_notified_at)
        VALUES (${orderId}, ${shopId}, ${user.id}, ${requestType}, ${reason}, ${ledger.handover_notified_at})
        ON CONFLICT DO NOTHING RETURNING id, status, created_at, handover_notified_at
      `;
      if (!created) return { error: "Une demande de retour est déjà en cours pour cette boutique et cette commande.", status: 409 };

      await tx`
        INSERT INTO order_status_history (order_id, shop_id, from_status, to_status, actor_id, actor_role, reason, metadata)
        VALUES (${orderId}, ${shopId}, ${ledger.delivery_status}, ${ledger.delivery_status},
                ${user.id}, 'buyer', 'buyer_return_requested',
                ${JSON.stringify({ returnRequestId: created.id, requestType })}::jsonb)
      `;
      await tx`INSERT INTO security_audit_log (user_id, action, resource_type, resource_id)
        VALUES (${user.id}, 'buyer_return_requested', 'order', ${orderId})`;
      return { ok: true, requestId: Number(created.id), status: created.status, createdAt: created.created_at,
        handoverNotifiedAt: created.handover_notified_at, orderId: Number(orderId), shopId,
        requestType, payoutStatus: ledger.payout_status };
    });

    if (result.error) return Response.json({ error: result.error }, { status: result.status });
    const admins = await sql`SELECT id FROM users WHERE role = 'admin' AND status <> 'suspended'`;
    const labels = { withdrawal: "rétractation", defect: "produit défectueux", non_conformity: "produit non conforme", other: "autre motif de retour" };
    for (const admin of admins) await createNotification({
      userId: admin.id, type: "order_return_request",
      title: `Demande de retour — commande #${result.orderId}`,
      body: `Nouvelle demande (${labels[result.requestType]}) reçue pour la boutique #${result.shopId}.`,
      link: "/admin/returns", data: { returnRequestId: result.requestId, orderId: result.orderId, shopId: result.shopId },
    });
    return Response.json({
      ok: true, requestId: result.requestId, status: result.status, createdAt: result.createdAt,
      handoverNotifiedAt: result.handoverNotifiedAt, payoutStatus: result.payoutStatus,
      message: result.payoutStatus === "held"
        ? "Votre demande est enregistrée. Le solde de cette boutique reste bloqué pendant son examen."
        : result.payoutStatus === "released"
          ? "Votre demande est enregistrée. Le solde de cette boutique est suspendu : le vendeur ne peut pas le retirer tant qu'elle n'est pas traitée."
          : "Votre demande est enregistrée et transmise à l'administration. Si le vendeur a déjà été payé, aucun transfert ne sera annulé automatiquement ; l'équipe examinera votre demande.",
    });
  } catch (err) {
    console.error("[orders/return-request]", err);
    return Response.json({ error: "Impossible d'enregistrer votre demande de retour." }, { status: 500 });
  }
}
