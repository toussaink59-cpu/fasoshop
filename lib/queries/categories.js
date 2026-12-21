import sql from "@/lib/db";

// Catégories principales avec leurs sous-catégories imbriquées.
export async function getCategoriesTree({ throwOnError = false } = {}) {
  try {

  const [rows, countRows, directCountRows] = await Promise.all([
    sql`SELECT id, name, slug, parent_id, emoji, sort_order FROM categories ORDER BY parent_id NULLS FIRST, sort_order`,
    sql`
      SELECT root.id AS root_id, COUNT(DISTINCT p.id) FILTER (WHERE s.id IS NOT NULL)::int AS product_count
      FROM categories root
      LEFT JOIN categories leaf ON leaf.id = root.id OR leaf.parent_id = root.id
      LEFT JOIN products p ON p.category_id = leaf.id AND p.status = 'active' AND p.stock_quantity > 0
      LEFT JOIN shops s ON s.id = p.shop_id AND s.status = 'active'
      WHERE root.parent_id IS NULL
      GROUP BY root.id
    `,
    sql`
      SELECT c.id AS category_id, COUNT(DISTINCT p.id) FILTER (WHERE s.id IS NOT NULL)::int AS product_count
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id AND p.status = 'active' AND p.stock_quantity > 0
      LEFT JOIN shops s ON s.id = p.shop_id AND s.status = 'active'
      GROUP BY c.id
    `,
  ]);
  const countMap = new Map(countRows.map((row) => [String(row.root_id), Number(row.product_count) || 0]));
  const directCountMap = new Map(directCountRows.map((row) => [String(row.category_id), Number(row.product_count) || 0]));

  const parents = rows.filter((r) => !r.parent_id);
  return parents.map((parent) => ({
    ...parent,
    product_count: countMap.get(String(parent.id)) || 0,
    direct_product_count: directCountMap.get(String(parent.id)) || 0,
    children: rows
      .filter((r) => r.parent_id === parent.id)
      .map((child) => ({
        ...child,
        product_count: directCountMap.get(String(child.id)) || 0,
      })),
  }));
  } catch (err) {
    console.error('[categories.js:getCategoriesTree] DB error:', err.message);
    if (throwOnError) throw err;
    return [];
  }
}
