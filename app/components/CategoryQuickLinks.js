import Link from "next/link";
import styles from "./CategoryQuickLinks.module.css";

export default function CategoryQuickLinks({ categories = [] }) {
  const childrenWithProducts = categories
    .flatMap((category) => category.children || [])
    .filter((category) => Number(category.product_count) > 0);
  const available = (childrenWithProducts.length
    ? childrenWithProducts
    : categories.filter((category) => Number(category.product_count) > 0)
  ).slice(0, 5);

  return (
    <nav className={styles.section} aria-label="Catégories disponibles">
      <div className={styles.track}>
        <Link href="/shop" className={styles.item}>
          <span className={styles.icon} aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>
          </span>
          <span className={styles.label}>Tout</span>
        </Link>
        {available.map((category) => (
          <Link
            key={category.id}
            href={"/shop?category=" + encodeURIComponent(category.slug)}
            className={styles.item}
          >
            <span className={styles.icon} aria-hidden="true">{category.emoji || "•"}</span>
            <span className={styles.label}>{category.name}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
