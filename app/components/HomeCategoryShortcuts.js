import Link from "next/link";
import styles from "./HomeCategoryShortcuts.module.css";

export default function HomeCategoryShortcuts({ categories = [], hasError = false }) {
  const available = Array.isArray(categories) ? categories : [];
  const leafCategories = available.flatMap((parent) => {
    const children = (parent.children || []).filter((child) => Number(child.active_product_count) > 0);
    if (children.length) return children;
    return Number(parent.active_product_count) > 0 ? [parent] : [];
  });
  const shortcuts = [
    { id: "all", name: "Tout voir", slug: null, emoji: "✦", count: null },
    ...leafCategories.map((category) => ({
      id: category.id, name: category.name, slug: category.slug,
      emoji: category.emoji || category.name?.slice(0, 1) || "✦",
      count: Number(category.active_product_count) || 0,
    })),
  ];

  return (
    <nav className={styles.section} aria-label="Raccourcis catégories">
      <div className={styles.heading}>
        <h2>Explorer les catégories</h2>
        <Link href="/shop">Tout le catalogue <span aria-hidden="true">→</span></Link>
      </div>

      <div className={styles.track}>
        {shortcuts.map((category) => (
          <Link
            key={category.id}
            href={category.slug ? "/shop?category=" + encodeURIComponent(category.slug) : "/shop"}
            className={styles.shortcut}
          >
            <span className={styles.circle} aria-hidden="true">{category.emoji}</span>
            <span className={styles.name}>{category.name}</span>
            {category.count != null && (
              <span className={styles.count}>
                {category.count} {category.count > 1 ? "produits" : "produit"}
              </span>
            )}
          </Link>
        ))}
      </div>

      {hasError && (
        <p className={styles.notice} role="status">
          Les catégories ne sont pas disponibles pour le moment.
          <Link href="/shop">Parcourir le catalogue</Link>
        </p>
      )}
    </nav>
  );
}
