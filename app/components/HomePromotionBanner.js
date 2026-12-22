import Image from "next/image";
import Link from "next/link";
import {hasDiscount,discountPercent} from "@/app/components/PriceDisplay";
import styles from "./HomePromotionBanner.module.css";
function fcfa(v){const n=Number(v);return Number.isFinite(n)?n.toLocaleString("fr-FR")+" FCFA":"";}
export default function HomePromotionBanner({products=[]}){
 const discounted=(Array.isArray(products)?products:[]).filter(p=>hasDiscount(p)&&Number(p.stock_quantity)>0).sort((a,b)=>discountPercent(b)-discountPercent(a));
 const p=discounted[0];if(!p)return null;const saved=Number(p.compare_at_price)-Number(p.price);
 return <section className={styles.banner} aria-label="Offre à prix réduit">
  <div className={styles.copy}><span className={styles.eyebrow}>Prix réduit</span><h2>Une offre à découvrir</h2><p>{p.name}</p>
   <div className={styles.prices}><span>Économisez {fcfa(saved)}</span></div>
   <Link href={"/shop/"+p.id} className={styles.cta}>Voir le produit <span aria-hidden="true">→</span></Link>
  </div>
  <div className={styles.visual}><span className={styles.badge} aria-label={"Réduction de "+discountPercent(p)+" pour cent"}>-{discountPercent(p)}%</span>{p.images?.[0]?<Image src={p.images[0]} alt={p.name} fill sizes="(max-width: 767px) 36vw, 300px" className={styles.image} loading="lazy"/>:null}</div>
 </section>;
}
