import sql from "@/lib/db";

// Catégories principales avec leurs sous-catégories imbriquées.
export async function getCategoriesTree({ throwOnError = false } = {}) {
  try {

  const rows = await sql`
    SELECT c.id, c.name, c.slug, c.parent_id, c.emoji, c.sort_order,
      COALESCE((
        SELECT COUNT(*)::int
        FROM products p
        JOIN shops s ON s.id = p.shop_id
        WHERE p.status = 'active'
          AND s.status = 'active'
          AND p.stock_quantity > 0
          AND (
            p.category_id = c.id
            OR p.category_id IN (
              SELECT child.id FROM categories child WHERE child.parent_id = c.id
            )
          )
      ), 0) AS active_product_count
    FROM categories c
    ORDER BY c.parent_id NULLS FIRST, c.sort_order
  `;

  const parents = rows.filter((r) => !r.parent_id);
  return parents.map((parent) => ({
    ...parent,
    children: rows.filter((r) => r.parent_id === parent.id),
  }));
  } catch (err) {
    console.error('[categories.js:getCategoriesTree] DB error:', err.message);
    if (throwOnError) throw err;
    return [];
  }
}
