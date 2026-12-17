import { sameOrigin } from "@/lib/csrf";
import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";
import { rateLimit, clientKey } from "@/lib/rate-limit";

const cleanNote = (value) => typeof value === "string"
  ? value.replace(/[<>\x00-\x1F]/g, " ").trim().slice(0, 1000)
  : "";

export async function PATCH(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const guardError = await adminGuard(request);
  if (guardError) return guardError;
  const adminId = request.headers.get("x-user-id");
  if (!adminId) return Response.json({ error: "Accès refusé." }, { status: 403 });
  if (!(await rateLimit(`admin:shop-change:${clientKey(request)}`, { limit: 10, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop d'actions. Réessayez dans une minute." }, { status: 429 });
  }

  const { id } = await params;
  const requestId = Number(id);
  if (!Number.isSafeInteger(requestId) || requestId <= 0) return Response.json({ error: "Demande invalide." }, { status: 400 });

  const body = await request.json().catch(() => null);
  const action = String(body?.action || "");
  const adminNote = cleanNote(body?.adminNote);
  if (!["approve", "reject"].includes(action)) return Response.json({ error: "Décision invalide." }, { status: 400 });
  if (action === "reject" && adminNote.length < 10) return Response.json({ error: "Un motif de rejet de 10 caractères minimum est requis." }, { status: 400 });

  try {
    const result = await sql.begin(async (tx) => {
      const [requestRow] = await tx`
        SELECT id, shop_id, vendor_id, change_type, old_value, new_value, status
        FROM shop_change_requests WHERE id = ${requestId} FOR UPDATE
      `;
      if (!requestRow) return { error: "Demande introuvable.", status: 404 };
      if (requestRow.status !== "pending") return { error: "Cette demande a déjà été traitée.", status: 409 };

      const [shop] = await tx`SELECT id, city, mobile_money_number, COALESCE(mobile_money_provider, mobile_money_operator) AS mobile_money_operator FROM shops WHERE id = ${requestRow.shop_id} FOR UPDATE`;
      if (!shop) return { error: "Boutique introuvable.", status: 404 };

      if (action === "approve") {
        if (requestRow.change_type === "city" && shop.city !== requestRow.old_value.city) {
          return { error: "La ville a changé depuis la demande. Vérification manuelle nécessaire.", status: 409 };
        }
        if (requestRow.change_type === "mobile_money" && (shop.mobile_money_number !== requestRow.old_value.number || shop.mobile_money_operator !== requestRow.old_value.operator)) {
          return { error: "Les coordonnées Mobile Money ont changé depuis la demande. Vérification manuelle nécessaire.", status: 409 };
        }
        if (requestRow.change_type === "city") {
          await tx`UPDATE shops SET city = ${requestRow.new_value.city} WHERE id = ${shop.id}`;
        } else {
          const number = String(requestRow.new_value.number || "");
          const operator = String(requestRow.new_value.operator || "");
          if (!/^\d{8,15}$/.test(number) || !["orange_money", "moov_money"].includes(operator)) {
            return { error: "Les nouvelles coordonnées Mobile Money sont invalides.", status: 409 };
          }
          await tx`
            UPDATE shops
            SET mobile_money_number = ${number},
                mobile_money_operator = ${operator},
                mobile_money_provider = ${operator}
            WHERE id = ${shop.id}
          `;
        }
      }

      const nextStatus = action === "approve" ? "approved" : "rejected";
      await tx`
        UPDATE shop_change_requests
        SET status = ${nextStatus},
            admin_note = ${adminNote || null},
            reviewed_by = ${adminId},
            reviewed_at = NOW()
        WHERE id = ${requestId}
      `;
      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id)
        VALUES (${adminId}, ${action === "approve" ? "shop_change_approved" : "shop_change_rejected"}, 'shop_change_request', ${requestId})
      `;
      return { ok: true, vendorId: Number(requestRow.vendor_id), type: requestRow.change_type, status: nextStatus };
    });

    if (result.error) return Response.json({ error: result.error }, { status: result.status });
    await createNotification({
      userId: result.vendorId,
      type: "shop_change_request",
      title: result.status === "approved" ? "Modification de boutique approuvée" : "Modification de boutique refusée",
      body: result.status === "approved"
        ? "L'administration a approuvé votre demande de modification."
        : `L'administration a refusé votre demande. Motif : ${adminNote || "Non précisé"}`,
      link: "/vendor/account",
      data: { requestId, changeType: result.type, status: result.status },
    });
    return Response.json({ ok: true, status: result.status });
  } catch (err) {
    console.error("[admin/shop-change-requests PATCH]", err);
    return Response.json({ error: "Impossible de traiter la demande." }, { status: 500 });
  }
}
