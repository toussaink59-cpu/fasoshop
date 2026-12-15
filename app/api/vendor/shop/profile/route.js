import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";

const ENTITY_TYPES = new Set(["individual", "company"]);
const ACTIVITY_NATURES = new Set(["non_professional", "professional", "to_review"]);

function clean(value, max, field) {
  if (value == null) return null;
  if (typeof value !== "string") throw new Error(`Le champ ${field} est invalide.`);
  const valueClean = value.trim();
  if (valueClean.length > max) throw new Error(`Le champ ${field} est trop long.`);
  return valueClean || null;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "vendor") return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });
  try {
    const [shop] = await sql`
      SELECT id, name, legal_entity_type, activity_nature, activity_description,
        business_name, business_address, is_regulated_activity, regulated_activity_details,
        rccm_number, ifu_number, professional_authorization_type,
        professional_authorization_number, professional_authorization_expires_at,
        identity_verification_status, identity_profile_submitted_at,
        public_seller_information_acknowledged
      FROM shops WHERE vendor_id = ${user.id} LIMIT 1
    `;
    if (!shop) return NextResponse.json({ error: "Boutique introuvable." }, { status: 404 });
    return NextResponse.json({ shop }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[vendor/shop/profile] load failed:", error?.message || error);
    return NextResponse.json({ error: "Impossible de charger le profil professionnel." }, { status: 500 });
  }
}

export async function PATCH(request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user || user.role !== "vendor") return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });

  const ipAllowed = await rateLimit(`vendor-profile:ip:${clientKey(request)}`, { limit: 8, windowMs: 60_000 });
  const userAllowed = await rateLimit(`vendor-profile:user:${user.id}`, { limit: 8, windowMs: 60_000 });
  if (!ipAllowed || !userAllowed) return NextResponse.json({ error: "Trop de modifications. Réessayez dans une minute." }, { status: 429 });

  try {
    const body = await request.json();
    if (body.publicSellerInformationAcknowledged !== true) {
      return NextResponse.json({
        error: "Confirmez que les informations professionnelles indiquées pourront être consultées par les acheteurs."
      }, { status: 400 });
    }
    if (!ENTITY_TYPES.has(body.legalEntityType)) {
      return NextResponse.json({ error: "Choisissez la forme du titulaire de la boutique." }, { status: 400 });
    }
    if (!ACTIVITY_NATURES.has(body.activityNature)) {
      return NextResponse.json({ error: "Précisez si l'activité est professionnelle ou non." }, { status: 400 });
    }
    const activityDescription = clean(body.activityDescription, 1500, "activité");
    const businessName = clean(body.businessName, 200, "nom commercial");
    const businessAddress = clean(body.businessAddress, 500, "adresse professionnelle");
    const regulatedActivityDetails = clean(body.regulatedActivityDetails, 800, "activité réglementée");
    const rccmNumber = clean(body.rccmNumber, 100, "RCCM");
    const ifuNumber = clean(body.ifuNumber, 100, "IFU");
    const professionalAuthorizationType = clean(body.professionalAuthorizationType, 120, "type d'autorisation");
    const professionalAuthorizationNumber = clean(body.professionalAuthorizationNumber, 120, "numéro d'autorisation");
    const authorizationExpiresAt = body.professionalAuthorizationExpiresAt
      ? String(body.professionalAuthorizationExpiresAt)
      : null;
    const isRegulatedActivity = body.isRegulatedActivity === true;

    if (!activityDescription || activityDescription.length < 10) {
      return NextResponse.json({ error: "Décrivez votre activité en au moins 10 caractères." }, { status: 400 });
    }
    if (!businessAddress || businessAddress.length < 5) {
      return NextResponse.json({ error: "Indiquez l'adresse ou la localisation de votre activité." }, { status: 400 });
    }
    if (body.isRegulatedActivity === true && (!regulatedActivityDetails || regulatedActivityDetails.length < 5)) {
      return NextResponse.json({ error: "Précisez l'activité réglementée ou l'autorisation concernée." }, { status: 400 });
    }
    if (authorizationExpiresAt) {
      const parsedDate = new Date(`${authorizationExpiresAt}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(authorizationExpiresAt) ||
          Number.isNaN(parsedDate.getTime()) ||
          parsedDate.toISOString().slice(0, 10) !== authorizationExpiresAt) {
        return NextResponse.json({ error: "Date d'expiration invalide." }, { status: 400 });
      }
    }

    const [shop] = await sql`
      UPDATE shops
      SET legal_entity_type = ${body.legalEntityType},
          activity_nature = ${body.activityNature},
          activity_description = ${activityDescription},
          business_name = ${businessName},
          business_address = ${businessAddress},
          is_regulated_activity = ${isRegulatedActivity},
          status = 'pending',
          public_seller_information_acknowledged = TRUE,
          public_seller_information_acknowledged_at = NOW(),
          regulated_activity_details = ${regulatedActivityDetails},
          rccm_number = ${rccmNumber},
          ifu_number = ${ifuNumber},
          professional_authorization_type = ${professionalAuthorizationType},
          professional_authorization_number = ${professionalAuthorizationNumber},
          professional_authorization_expires_at = ${authorizationExpiresAt},
          identity_profile_submitted_at = NOW(),
          identity_verification_status = CASE
            WHEN identity_verification_status = 'verified' THEN 'pending'
            ELSE 'pending'
          END,
          identity_reviewed_at = NULL,
          identity_reviewed_by = NULL,
          identity_review_note = NULL
      WHERE vendor_id = ${user.id}
      RETURNING id, name, legal_entity_type, activity_nature, activity_description,
        business_name, business_address, is_regulated_activity, regulated_activity_details,
        rccm_number, ifu_number, professional_authorization_type,
        professional_authorization_number, professional_authorization_expires_at,
        identity_verification_status, identity_profile_submitted_at,
        public_seller_information_acknowledged
    `;
    if (!shop) return NextResponse.json({ error: "Boutique introuvable." }, { status: 404 });
    return NextResponse.json({ shop });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    if (error instanceof Error && error.message.startsWith("Le champ")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("[vendor/shop/profile] update failed:", error?.message || error);
    return NextResponse.json({ error: "Impossible d'enregistrer le profil professionnel." }, { status: 500 });
  }
}
