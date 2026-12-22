import sql from "@/lib/db";
import { parseImages } from "@/lib/queries/products";

// Boutique publique : uniquement les boutiques actives
export async function getPublicShop(id) {
  try {

  const [shop] = await sql`
    SELECT s.id, s.name, s.description, s.city, s.created_at,
           (s.identity_verification_status = 'verified') AS shop_verified,
           CASE WHEN s.public_seller_information_acknowledged THEN u.full_name END AS vendor_display_name,
           CASE WHEN s.public_seller_information_acknowledged THEN s.legal_entity_type END AS legal_entity_type,
           CASE WHEN s.public_seller_information_acknowledged THEN s.activity_nature END AS activity_nature,
           CASE WHEN s.public_seller_information_acknowledged THEN s.business_name END AS business_name,
           CASE WHEN s.public_seller_information_acknowledged THEN s.business_address END AS business_address,
           CASE WHEN s.public_seller_information_acknowledged THEN s.rccm_number END AS rccm_number,
           CASE WHEN s.public_seller_information_acknowledged THEN s.ifu_number END AS ifu_number,
           CASE WHEN s.public_seller_information_acknowledged THEN s.professional_authorization_type END AS professional_authorization_type,
           CASE WHEN s.public_seller_information_acknowledged THEN s.professional_authorization_number END AS professional_authorization_number
    FROM shops s
    JOIN users u ON u.id = s.vendor_id
    WHERE s.id = ${id} AND s.status = 'active'
  `;
  return shop || null;
  } catch (err) {
    console.error('[shopPublic.js:getPublicShop] DB error:', err.message);
    return [];
  }
}

// Produits ACTIFS ET EN STOCK d'une boutique (vitrine = que du vendable)
export async function getShopProducts(shopId) {
  try {

  const rows = await sql`
    SELECT p.id, p.name, p.price, p.compare_at_price, p.images, p.stock_quantity, p.condition,
           s.id AS shop_id, s.name AS shop_name,
           (s.identity_verification_status = 'verified') AS shop_verified
    FROM products p
    JOIN shops s ON s.id = p.shop_id
    WHERE p.shop_id = ${shopId}
      AND p.status = 'active'
      AND p.stock_quantity > 0
    ORDER BY p.created_at DESC
  `;
  return rows.map((p) => ({ ...p, images: parseImages(p.images) }));
  } catch (err) {
    console.error('[shopPublic.js:getShopProducts] DB error:', err.message);
    return [];
  }
}