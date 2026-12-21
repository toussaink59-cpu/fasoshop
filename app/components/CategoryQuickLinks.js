
import Link from "next/link";
import styles from "./CategoryQuickLinks.module.css";

export default function CategoryQuickLinks({ categories = [] }) {
  const available = categories.flatMap((parent) => {
    const children = (parent.children || [])
      .filter((category) => Number(category.product_count) > 0)
      .map((category) => ({
        id: category.id,
        name: category.name,
        slug: category.slug,
        emoji: category.emoji || parent.emoji || "",
      }));

    const parentHasDirectProducts = Number(parent.direct_product_count) > 0;
    if (parentHasDirectProducts) {
      return [{
        id: parent.id,
        name: parent.name,
        slug: parent.slug,
        emoji: parent.emoji || "",
      }, ...children];
    }

    if (children.length) return children;
    if (Number(parent.product_count) > 0) {
      return [{
        id: parent.id,
        name: parent.name,
        slug: parent.slug,
        emoji: parent.emoji || "",
      }];
    }
    return [];
  }).slice(0, 5);

  return (
    <nav id="categories" className={styles.section} aria-label="Catégories disponibles">
      <div className={styles.heading}>
        <h2>Catégories</h2>
        <Link href="/shop">Tout voir <span aria-hidden="true">→</span></Link>
      </div>
      <div className={styles.track}>
        <Link href="/shop" className={styles.item}>
          <span className={styles.icon} aria-hidden="true">✦</span>
          <span className={styles.label}>Tout</span>
        </Link>
        {available.map((category) => (
          <Link
            key={category.id}
            href={"/shop?category=" + encodeURIComponent(category.slug)}
            className={styles.item}
          >
            <span className={styles.icon} aria-hidden="true">
              {category.emoji || category.name?.slice(0, 1) || "•"}
            </span>
            <span className={styles.label}>{category.name}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
