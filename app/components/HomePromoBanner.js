import Link from "next/link";
import { hasDiscount, discountPercent } from "@/app/components/PriceDisplay";
import styles from "./HomePromoBanner.module.css";

export default function HomePromoBanner({ products = [] }) {
  const discounted = (Array.isArray(products) ? products : [])
    .filter((product) => hasDiscount(product) && Number(product.stock_quantity) > 0)
    .sort((a, b) => discountPercent(b) - discountPercent(a));

  if (discounted.length === 0) return null;

  const featured = discounted[0];
  const maximumDiscount = discountPercent(featured);

  return (
    <aside className={styles.banner} aria-label="Sélection de prix réduits">
      <div className={styles.copy}>
        <span className={styles.eyebrow}>Prix réduits</span>
        <h2>Jusqu’à <strong>-{maximumDiscount}%</strong></h2>
        <p>
          Des prix réduits sur {discounted.length}{" "}
          {discounted.length > 1 ? "produits disponibles" : "produit disponible"}.
        </p>
        <Link href={"/shop/" + featured.id} className={styles.cta}>
          Voir l’offre <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div className={styles.visual} aria-hidden="true">
        <span className={styles.percent}>-{maximumDiscount}%</span>
        <span className={styles.spark}>✦</span>
      </div>
    </aside>
  );
}
