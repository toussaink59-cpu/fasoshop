import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { sendMail, emailTemplates } from "@/lib/email";
import { adminGuard } from "@/lib/adminAuth";

// PATCH /api/admin/shops/[id]
// Change le statut d'une boutique. Réservé aux admins (vérifié par proxy.js).
// body: { status: "active" | "suspended" | "pending" | "rejected", rejectionReason? }
// Si status === "rejected", rejectionReason est requis.
// Envoie une notification HTML au vendeur lors d'une validation ou d'un rejet.
export async function PATCH(request, { params }) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  const { id } = await params;

  try {
    const { status, rejectionReason } = await request.json();

    const allowedStatuses = ["active", "suspended", "pending", "rejected"];
    if (!allowedStatuses.includes(status)) {
      return Response.json(
        { error: "Statut invalide. Utilisez active, suspended, pending ou rejected." },
        { status: 400 }
      );
    }

    if (status === "rejected" && (!rejectionReason || !rejectionReason.trim())) {
      return Response.json(
        { error: "Un motif de rejet est requis." },
        { status: 400 }
      );
    }

    if (status === "active") {
      const [eligibility] = await sql`
        SELECT
          (s.id_document_url IS NOT NULL OR EXISTS (
            SELECT 1 FROM shop_verification_documents d
            WHERE d.shop_id = s.id AND d.document_type = 'identity'
              AND d.status IN ('pending', 'approved')
          )) AS has_identity_document,
          (s.is_regulated_activity = TRUE) AS is_regulated_activity,
          s.activity_nature,
          s.public_seller_information_acknowledged,
          (s.professional_authorization_expires_at IS NULL OR
            s.professional_authorization_expires_at >= CURRENT_DATE) AS activity_authorization_not_expired,
          EXISTS (
            SELECT 1 FROM shop_verification_documents d
            WHERE d.shop_id = s.id AND d.document_type = 'activity_authorization'
              AND d.status IN ('pending', 'approved')
          ) AS has_activity_authorization
        FROM shops s WHERE s.id = ${id}
      `;
      if (!eligibility) return Response.json({ error: "Boutique introuvable." }, { status: 404 });
      if (!eligibility.activity_nature || eligibility.activity_nature === "to_review") {
        return Response.json({ error: "Le vendeur doit préciser si son activité est professionnelle ou non professionnelle avant l'activation." }, { status: 409 });
      }
      if (!eligibility.public_seller_information_acknowledged) {
        return Response.json({ error: "Le vendeur doit confirmer la prise de connaissance des informations professionnelles visibles aux acheteurs avant l'activation." }, { status: 409 });
      }
      if (!eligibility.has_identity_document) {
        return Response.json({ error: "Aucune pièce d'identité n'a été transmise. Examinez le dossier avant d'activer la boutique." }, { status: 409 });
      }
      if (eligibility.is_regulated_activity &&
          (!eligibility.has_activity_authorization || !eligibility.activity_authorization_not_expired)) {
        return Response.json({ error: "Cette boutique déclare une activité réglementée. Un justificatif d'autorisation valide doit être transmis et examiné avant l'activation." }, { status: 409 });
      }
    }

    const [shop] = await sql`
      UPDATE shops
      SET status = ${status},
          rejection_reason = ${status === "rejected" ? rejectionReason.trim() : null},
          verified_at = CASE WHEN ${status} IN ('active', 'rejected') THEN NOW()::timestamp ELSE verified_at END,
          identity_verification_status = CASE
            WHEN ${status} = 'active' THEN 'verified'
            WHEN ${status} = 'rejected' THEN 'rejected'
            ELSE identity_verification_status
          END,
          identity_reviewed_at = CASE WHEN ${status} IN ('active', 'rejected') THEN NOW() ELSE identity_reviewed_at END,
          identity_review_note = CASE WHEN ${status} = 'rejected' THEN ${rejectionReason?.trim() || null} ELSE NULL END
      WHERE id = ${id}
      RETURNING id, name, status, vendor_id, rejection_reason
    `;

    if (!shop) {
      return Response.json({ error: "Boutique introuvable." }, { status: 404 });
    }

    if (status === "active" || status === "rejected") {
      await sql`
        UPDATE shop_verification_documents
        SET status = ${status === "active" ? "approved" : "rejected"},
            reviewed_at = NOW(),
            review_note = ${status === "rejected" ? rejectionReason.trim() : null}
        WHERE shop_id = ${shop.id} AND status = 'pending'
      `;
    }

 // Notifier le vendeur avec templates HTML professionnels
    if (status === "active" || status === "rejected") {
      const [vendor] = await sql`
        SELECT email, full_name FROM users WHERE id = ${shop.vendor_id}
      `;
      if (vendor?.email) {
        try {
          if (status === "active") {
            const tpl = emailTemplates.shopApproved({
              shopName: shop.name,
              ownerName: vendor.full_name,
            });
            await sendMail({
              to: vendor.email,
              subject: tpl.subject,
              html: tpl.html,
            });
          } else {
            const tpl = emailTemplates.shopRejected({
              shopName: shop.name,
              ownerName: vendor.full_name,
              reason: shop.rejection_reason,
            });
            await sendMail({
              to: vendor.email,
              subject: tpl.subject,
              html: tpl.html,
            });
          }
        } catch (emailErr) {
          // Non bloquant : l'email échoue mais la boutique est quand même mise à jour
          console.error("[admin/shops] Email non envoyé:", emailErr.message);
        }
      }
    }

    
    // NOTIF: shop_verified/rejected - vendeur voit la décision dans sa cloche
    try {
      await createNotification({
        userId: shop.vendor_id,
        type: status === "active" ? 'shop_verified' : (status === "rejected" ? 'shop_rejected' : 'shop_verified'),
        title: status === "active"
          ? 'Boutique approuvée ✅'
          : (status === "rejected" ? 'Boutique refusée' : 'Boutique mise à jour'),
        body: status === "active"
          ? 'Votre boutique ' + shop.name + ' est vérifiée — vente sans limite activée'
          : (status === "rejected"
              ? 'Motif : ' + (shop.rejection_reason || 'non précisé') + ' — corrigez et resoumettez'
              : 'Statut mis à jour : ' + status),
        link: '/vendor/settings',
        data: { shopId: shop.id, status },
      });
    } catch (notifErr) {
      console.error('[notif] shop status error:', notifErr.message);
    }

    return Response.json({ shop });
  } catch (err) {
    console.error("Erreur mise à jour statut boutique:", err);
    return Response.json(
      { error: "Erreur serveur lors de la mise à jour du statut." },
      { status: 500 }
    );
  }
}