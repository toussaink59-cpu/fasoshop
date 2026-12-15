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
             u.full_name AS vendor_display_name,
             s.legal_entity_type, s.activity_nature,
             s.business_name, s.business_address,
             s.city, s.rccm_number, s.ifu_number,
             s.professional_authorization_type,
             s.professional_authorization_number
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