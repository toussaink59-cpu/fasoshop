import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";

// GET : boutique du vendeur connecté (réponse JSON garantie)
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || (user.role !== "vendor" && user.role !== "admin")) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const rows = await sql`
      SELECT s.id, s.vendor_id, s.name, s.description, s.status, s.created_at,
        s.mobile_money_number, s.mobile_money_operator,
        COALESCE(
          (SELECT d.document_subtype FROM shop_verification_documents d
           WHERE d.shop_id = s.id AND d.document_type = 'identity'
             AND d.status IN ('pending', 'approved')
           ORDER BY d.uploaded_at DESC LIMIT 1),
          s.id_document_type
        ) AS id_document_type,
        COALESCE(
          (SELECT RIGHT(COALESCE(d.document_reference, ''), 4) FROM shop_verification_documents d
           WHERE d.shop_id = s.id AND d.document_type = 'identity'
             AND d.status IN ('pending', 'approved')
           ORDER BY d.uploaded_at DESC LIMIT 1),
          RIGHT(COALESCE(s.id_document_number, ''), 4)
        ) AS id_document_number_suffix,
        s.rejection_reason, s.verified_at, s.city,
        s.main_category_id, s.mobile_money_provider, s.delivers_own_orders,
        s.delivery_fee, s.offers_delivery, s.offers_pickup,
        s.legal_entity_type, s.activity_nature, s.activity_description,
        s.business_name, s.business_address, s.is_regulated_activity,
        s.regulated_activity_details, s.rccm_number, s.ifu_number,
        s.professional_authorization_type, s.professional_authorization_number,
        s.professional_authorization_expires_at, s.identity_verification_status,
        s.identity_profile_submitted_at, s.identity_reviewed_at, s.identity_review_note,
        s.public_seller_information_acknowledged, s.public_seller_information_acknowledged_at,
        (
          s.id_document_url IS NOT NULL OR EXISTS (
            SELECT 1 FROM shop_verification_documents d
            WHERE d.shop_id = s.id AND d.document_type = 'identity'
              AND d.status IN ('pending', 'approved')
          )
        ) AS has_id_document
      FROM shops s
      WHERE s.vendor_id = ${user.id}
      LIMIT 1
    `;

    return NextResponse.json({ shop: rows[0] || null }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[vendor/shop] GET error:", err);
    // Audit KIMOXA - correctif SEC-1 : le message d'erreur brut (err.message)
    // ne doit jamais être renvoyé au client (fuite d'information interne :
    // noms de colonnes SQL, chemins, etc.). Il reste dans les logs serveur
    // via console.error ci-dessus, ce qui suffit pour le débogage.
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

// PATCH : identité, Mobile Money, ville, options livraison
export async function PATCH(request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origine non autorisée" }, { status: 403 });
  try {
    const user = await getCurrentUser();
    if (!user || (user.role !== "vendor" && user.role !== "admin")) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const ipAllowed = await rateLimit(`vendor-shop-patch:ip:${clientKey(request)}`, { limit: 10, windowMs: 60_000 });
    const userAllowed = await rateLimit(`vendor-shop-patch:user:${user.id}`, { limit: 10, windowMs: 60_000 });
    if (!ipAllowed || !userAllowed) return NextResponse.json({ error: "Trop de modifications. Réessayez dans une minute." }, { status: 429 });

    const rows = await sql`SELECT id, city, mobile_money_number, mobile_money_operator FROM shops WHERE vendor_id = ${user.id}`;
    if (!rows[0]) {
      return NextResponse.json({ error: "Boutique introuvable" }, { status: 404 });
    }
    const shopId = rows[0].id;

    const body = await request.json().catch(() => ({}));
    const {
      mobileMoneyNumber,
      mobileMoneyOperator,
      city,
      deliveryFee,
      offersDelivery,
      offersPickup,
    } = body;

    const fields = [];
    const values = [];
    let idx = 1;

    if (mobileMoneyNumber !== undefined) {
      const cleaned = String(mobileMoneyNumber).replace(/\s+/g, "");
      if (!/^\d{8,15}$/.test(cleaned)) {
        return NextResponse.json({ error: "Numéro Mobile Money invalide (8-15 chiffres)" }, { status: 400 });
      }
      fields.push(`mobile_money_number = $${idx++}`);
      values.push(cleaned);
      if (mobileMoneyOperator === undefined) {
        fields.push("mobile_money_provider = COALESCE(mobile_money_provider, mobile_money_operator)");
      }
    }

    if (mobileMoneyOperator !== undefined) {
      if (!["orange_money", "moov_money"].includes(mobileMoneyOperator)) {
        return NextResponse.json({ error: "Opérateur invalide" }, { status: 400 });
      }
      fields.push(`mobile_money_operator = $${idx++}`);
      values.push(mobileMoneyOperator);
      fields.push('mobile_money_provider = ' + String.fromCharCode(36) + idx++);
      values.push(mobileMoneyOperator);
    }

    if (city !== undefined) {
      const cleanedCity = String(city).trim();
      if (!cleanedCity || cleanedCity.length > 80) {
        return NextResponse.json({ error: "Indiquez une ville valide (80 caractères maximum)." }, { status: 400 });
      }
      fields.push(`city = $${idx++}`);
      values.push(cleanedCity);
    }

    if (deliveryFee !== undefined) {
      const fee = Math.max(0, Math.min(50000, Number(deliveryFee) || 0));
      fields.push(`delivery_fee = $${idx++}`);
      values.push(fee);
    }

    if (offersDelivery !== undefined) {
      fields.push(`offers_delivery = $${idx++}`);
      values.push(Boolean(offersDelivery));
    }

    if (offersPickup !== undefined) {
      fields.push(`offers_pickup = $${idx++}`);
      values.push(Boolean(offersPickup));
    }

    if (fields.length === 0) {
      return NextResponse.json({ error: "Aucune modification fournie" }, { status: 400 });
    }

    values.push(shopId);
    const changesPayoutDestination =
      mobileMoneyNumber !== undefined || mobileMoneyOperator !== undefined;
    const updated = await sql.begin(async (tx) => {
      const [lockedShop] = await tx`SELECT id, city, mobile_money_number, mobile_money_operator FROM shops WHERE id = ${shopId} FOR UPDATE`;
      if (!lockedShop) throw Object.assign(new Error("Boutique introuvable"), { code: "shop_missing" });
      if (city !== undefined && lockedShop.city) {
        throw Object.assign(new Error("La ville est déjà enregistrée. Demandez une modification à l'administration."), { code: "shop_change_request_required" });
      }
      if ((mobileMoneyNumber !== undefined || mobileMoneyOperator !== undefined) && lockedShop.mobile_money_number) {
        throw Object.assign(new Error("Les coordonnées Mobile Money sont déjà enregistrées. Demandez une modification à l'administration."), { code: "shop_change_request_required" });
      }

      if (changesPayoutDestination) {
        const [pendingRequest] = await tx`
          SELECT id FROM payout_requests
          WHERE shop_id = ${shopId} AND status IN ('pending', 'approved')
          LIMIT 1 FOR UPDATE
        `;
        if (pendingRequest) {
          throw Object.assign(
            new Error("Le moyen de reversement ne peut pas être modifié pendant une demande de retrait en cours."),
            { code: "payout_pending" }
          );
        }
      }

      return tx.unsafe(
        `UPDATE shops SET ${fields.join(", ")}
         WHERE id = $${idx}
         RETURNING id, vendor_id, name, description, status, created_at,
           mobile_money_number, mobile_money_operator, id_document_type,
           id_document_number, rejection_reason, verified_at, city,
           main_category_id, mobile_money_provider, delivers_own_orders,
           delivery_fee, offers_delivery, offers_pickup,
           legal_entity_type, activity_nature, activity_description,
           business_name, business_address, is_regulated_activity,
           regulated_activity_details, rccm_number, ifu_number,
           professional_authorization_type, professional_authorization_number,
           professional_authorization_expires_at, identity_verification_status,
           identity_profile_submitted_at, identity_reviewed_at, identity_review_note,
           (id_document_url IS NOT NULL) AS has_id_document`,
        values
      );
    });

    return NextResponse.json({ shop: updated[0] });
  } catch (err) {
    if (err?.code === "payout_pending" || err?.code === "shop_change_request_required") return NextResponse.json({ error: err.message }, { status: 409 });
    console.error("[vendor/shop] PATCH error:", err);
    // Audit KIMOXA - correctif SEC-1 : voir la note équivalente dans GET().
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}