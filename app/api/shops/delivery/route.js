import { NextResponse } from "next/server";
import sql from "@/lib/db";

// GET /api/shops/delivery?ids=1,2,3
// Retourne les options de livraison EN DIRECT (jamais de prix périmé)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const ids = (searchParams.get("ids") || "")
      .split(",")
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n > 0);

    if (ids.length === 0) {
      return NextResponse.json({ shops: [] });
    }

    const rows = await sql`
      SELECT s.id, s.name, s.delivery_fee, s.offers_delivery, s.offers_pickup,
             (s.identity_verification_status = 'verified') AS identity_verified,
             CASE WHEN s.public_seller_information_acknowledged THEN u.full_name END AS vendor_display_name,
             CASE WHEN s.public_seller_information_acknowledged THEN s.legal_entity_type END AS legal_entity_type,
             CASE WHEN s.public_seller_information_acknowledged THEN s.activity_nature END AS activity_nature,
             CASE WHEN s.public_seller_information_acknowledged THEN s.business_name END AS business_name,
             CASE WHEN s.public_seller_information_acknowledged THEN s.business_address END AS business_address,
             s.city,
             CASE WHEN s.public_seller_information_acknowledged THEN s.rccm_number END AS rccm_number,
             CASE WHEN s.public_seller_information_acknowledged THEN s.ifu_number END AS ifu_number,
             CASE WHEN s.public_seller_information_acknowledged THEN s.professional_authorization_type END AS professional_authorization_type,
             CASE WHEN s.public_seller_information_acknowledged THEN s.professional_authorization_number END AS professional_authorization_number
      FROM shops s
      JOIN users u ON u.id = s.vendor_id
      WHERE s.id = ANY(${ids}) AND s.status = 'active'
    `;

    return NextResponse.json({ shops: rows }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (err) {
    console.error("[shops/delivery] GET error:", err);
    return NextResponse.json({ shops: [] });
  }
}