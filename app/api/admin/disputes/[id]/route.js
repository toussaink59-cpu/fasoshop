import { sameOrigin } from "@/lib/csrf";
import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";
import { rateLimit, clientKey } from "@/lib/rate-limit";

function cleanNotes(value) {
  return typeof value === "string"
    ? value.replace(/[<>\x00-\x1F]/g, " ").trim().slice(0, 1200)
    : "";
}

export async function PATCH(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ error: "Accès refusé." }, { status: 403 });
  if (!(await rateLimit(`admin:dispute:${clientKey(request)}`, { limit: 10, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop d'actions. Réessayez dans une minute." }, { status: 429 });
  }

  const { id } = await params;
  const disputeId = Number(id);
  if (!Number.isSafeInteger(disputeId) || disputeId <= 0) {
    return Response.json({ error: "Litige invalide." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const action = String(body?.action || "");
  const notes = cleanNotes(body?.notes);
  if (!["under_review", "refund_pending", "release_seller"].includes(action)) {
    return Response.json({ error: "Action de traitement invalide." }, { status: 400 });
  }
  if (action !== "under_review" && notes.length < 10) {
    return Response.json({ error: "Ajoutez une note administrative (10 caractères minimum)." }, { status: 400 });
  }

  try {
    const result = await sql.begin(async (tx) => {
      const [dispute] = await tx`
        SELECT id, order_id, shop_id, buyer_id, status
        FROM order_disputes
        WHERE id = ${disputeId}
        FOR UPDATE
      `;
      if (!dispute) return { error: "Litige introuvable.", status: 404 };
      if (dispute.status === "resolved") return { error: "Ce litige est déjà clôturé.", status: 409 };

      const nextStatus = action === "under_review"
        ? "under_review"
        : action === "refund_pending"
          ? "refund_pending"
          : "resolved";

      await tx`
        UPDATE order_disputes
        SET status = ${nextStatus},
            admin_notes = ${notes || null},
            reviewed_by = ${userId},
            reviewed_at = NOW()
        WHERE id = ${disputeId}
      `;

      if (action === "release_seller") {
        const [active] = await tx`
          SELECT COUNT(*)::int AS count
          FROM order_disputes
          WHERE order_id = ${dispute.order_id}
            AND id <> ${disputeId}
            AND status IN ('open', 'under_review', 'refund_pending')
        `;
        if (Number(active?.count || 0) === 0) {
          await tx`UPDATE orders SET dispute_open = FALSE WHERE id = ${dispute.order_id}`;
        }
      } else {
        await tx`UPDATE orders SET dispute_open = TRUE WHERE id = ${dispute.order_id}`;
      }

      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id)
        VALUES (${userId}, ${action === "release_seller" ? "admin_dispute_release_seller" : "admin_dispute_review"}, 'order_dispute', ${disputeId})
      `;

      return {
        ok: true,
        action,
        status: nextStatus,
        disputeId,
        orderId: Number(dispute.order_id),
        shopId: Number(dispute.shop_id),
        buyerId: Number(dispute.buyer_id),
      };
    });

    if (result.error) return Response.json({ error: result.error }, { status: result.status });

    await createNotification({
      userId: result.buyerId,
      type: "order_dispute",
      title: `Mise à jour du signalement — commande #${result.orderId}`,
      body: action === "release_seller"
        ? "L'administration a examiné le signalement et clôturé le litige sans remboursement. Le délai de 72 heures reste applicable avant libération du solde vendeur."
        : action === "refund_pending"
          ? "Votre signalement est en attente de traitement du remboursement. Le reversement vendeur reste bloqué."
          : "Votre signalement a été pris en charge par l'administration.",
      link: "/orders",
      data: { disputeId, orderId: result.orderId },
    });

    return Response.json({ ok: true, status: result.status });
  } catch (err) {
    console.error("[admin/disputes PATCH]", err);
    return Response.json({ error: "Impossible de mettre à jour le litige." }, { status: 500 });
  }
}
