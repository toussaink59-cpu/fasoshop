
import Link from "next/link";
import ProductCard from "@/app/components/ProductCard";
import styles from "./HomeTrendingSection.module.css";

export default function HomeTrendingSection({ products = [], user, hasError = false }) {
  const visibleProducts = (Array.isArray(products) ? products : [])
    .filter((product) => Number(product.stock_quantity) > 0)
    .slice(0, 3);

  return (
    <section className={styles.section} aria-labelledby="home-trending-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>Sélection Kimoxa</span>
          <h2 id="home-trending-title">Produits tendance</h2>
        </div>
        <Link href="/shop" className={styles.viewAll}>Voir tout <span aria-hidden="true">→</span></Link>
      </div>
      {hasError ? (
        <div className={styles.state} role="status">
          <strong>Les produits ne sont pas disponibles pour le moment.</strong>
          <span>Tu peux toujours consulter le catalogue.</span>
          <Link href="/shop">Ouvrir la boutique</Link>
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className={styles.state}>
          <strong>Aucun produit disponible pour le moment.</strong>
          <span>De nouveaux articles apparaîtront ici dès qu’ils seront en stock.</span>
          <Link href="/shop">Parcourir le catalogue</Link>
        </div>
      ) : (
        <div className={styles.grid}>
          {visibleProducts.map((product) => (
            <div className={styles.card} key={product.id}>
              <ProductCard p={product} user={user} compact />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
