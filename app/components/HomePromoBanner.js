import Image from "next/image";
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
  const image = Array.isArray(featured.images)
    ? featured.images.find((value) => typeof value === "string" && value.trim())
    : null;

  return (
    <aside className={styles.banner} aria-label="Sélection de produits à prix réduit">
      <div className={styles.copy}>
        <span className={styles.eyebrow}>Prix réduits</span>
        <h2>Jusqu’à <strong>-{maximumDiscount}%</strong></h2>
        <p>Découvrez les prix réduits actuellement disponibles sur Kimoxa.</p>
        <Link href={"/shop/" + featured.id} className={styles.cta}>
          Voir le produit <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div className={styles.visual}>
        {image ? (
          <Image
            src={image}
            alt={featured.name}
            fill
            sizes="(max-width: 390px) 92px, (max-width: 767px) 112px, 132px"
            loading="lazy"
            className={styles.productImage}
          />
        ) : (
          <span className={styles.percentFallback} aria-hidden="true">
            -{maximumDiscount}%
          </span>
        )}
        <span className={styles.percentBadge}>-{maximumDiscount}%</span>
      </div>
    </aside>
  );
}
