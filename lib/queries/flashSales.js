import sql from "@/lib/db";
import { parseImages } from "@/lib/queries/products";

// Produits actuellement en vente flash (date de fin non dépassée),
// triés par fin la plus proche en premier, limités à 8 produits.
export async function getActiveFlashSales() {
  try {
    const products = await sql`
      SELECT
        p.id,
        p.name,
        p.price,
        p.compare_at_price,
        p.stock_quantity,
        p.images,
        p.condition,
        p.flash_sale_ends_at,
        p.flash_sale_stock_snapshot,
        s.name AS shop_name,
        (s.identity_verification_status = 'verified') AS shop_verified,
        COALESCE(r.avg_rating, 0) AS avg_rating,
        COALESCE(r.review_count, 0) AS review_count
      FROM products p
      JOIN shops s ON s.id = p.shop_id
      LEFT JOIN (
        SELECT
          product_id,
          AVG(rating)::numeric(2,1) AS avg_rating,
          COUNT(*)::int AS review_count
        FROM reviews
        GROUP BY product_id
      ) r ON r.product_id = p.id
      WHERE p.flash_sale_ends_at IS NOT NULL
        AND p.flash_sale_ends_at > NOW()
        AND p.status = 'active'
        AND s.status = 'active'
        AND p.stock_quantity > 0
      ORDER BY p.flash_sale_ends_at ASC
      LIMIT 8
    `;

    return products.map((product) => ({
      ...product,
      images: parseImages(product.images),
    }));
  } catch (error) {
    console.error("[flashSales.js:getActiveFlashSales] DB error:", error.message);
    return [];
  }
}
