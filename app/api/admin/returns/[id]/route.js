import { sameOrigin } from "@/lib/csrf";
import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";
import { rateLimit, clientKey } from "@/lib/rate-limit";
function cleanNotes(value) { return typeof value === "string" ? value.replace(/[<>\x00-\x1F]/g, " ").trim().slice(0, 1200) : ""; }

export async function PATCH(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const guardError = await adminGuard(request);
  if (guardError) return guardError;
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ error: "Accès refusé." }, { status: 403 });
  if (!(await rateLimit(`admin:return-request:${clientKey(request)}`, { limit: 10, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop d'actions. Réessayez dans une minute." }, { status: 429 });
  }
  const { id } = await params, requestId = Number(id);
  if (!Number.isSafeInteger(requestId) || requestId <= 0) return Response.json({ error: "Demande invalide." }, { status: 400 });
  const body = await request.json().catch(() => null), action = String(body?.action || ""), notes = cleanNotes(body?.notes);
  if (!["under_review", "accept", "reject", "close"].includes(action)) return Response.json({ error: "Action invalide." }, { status: 400 });
  if (action !== "under_review" && notes.length < 10) return Response.json({ error: "Ajoutez une justification administrative (10 caractères minimum)." }, { status: 400 });

  try {
    const result = await sql.begin(async (tx) => {
      const [row] = await tx`SELECT id, order_id, shop_id, buyer_id, status FROM order_return_requests WHERE id = ${requestId} FOR UPDATE`;
      if (!row) return { error: "Demande introuvable.", status: 404 };
      if (["rejected", "closed"].includes(row.status)) return { error: "Cette demande est déjà clôturée.", status: 409 };
      const nextStatus = action === "under_review" ? "under_review" : action === "accept" ? "accepted" : action === "reject" ? "rejected" : "closed";
      await tx`UPDATE order_return_requests SET status = ${nextStatus}, admin_notes = ${notes || null},
        reviewed_by = ${userId}, reviewed_at = NOW() WHERE id = ${requestId}`;
      await tx`INSERT INTO security_audit_log (user_id, action, resource_type, resource_id)
        VALUES (${userId}, ${`admin_return_${action}`}, 'order_return_request', ${requestId})`;
      return { ok: true, status: nextStatus, requestId, orderId: Number(row.order_id), buyerId: Number(row.buyer_id) };
    });
    if (result.error) return Response.json({ error: result.error }, { status: result.status });
    await createNotification({
      userId: result.buyerId, type: "order_return_update",
      title: `Mise à jour de votre demande — commande #${result.orderId}`,
      body: action === "under_review" ? "L'administration examine votre demande de retour."
        : action === "accept" ? "Votre demande de retour est acceptée. L'équipe vous communiquera les modalités pratiques ; aucun remboursement automatique n'a été déclenché."
        : action === "reject" ? "Votre demande a été refusée. Consultez la justification communiquée par l'administration ; vos autres droits légaux restent applicables."
        : "Votre demande a été clôturée par l'administration.",
      link: "/orders", data: { returnRequestId: requestId, orderId: result.orderId, status: result.status },
    });
    return Response.json({ ok: true, status: result.status });
  } catch (err) {
    console.error("[admin/returns PATCH]", err);
    return Response.json({ error: "Impossible de mettre à jour la demande." }, { status: 500 });
  }
}
