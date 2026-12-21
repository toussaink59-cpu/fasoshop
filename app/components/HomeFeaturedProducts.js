import Link from "next/link";
import ProductCard from "@/app/components/ProductCard";
import styles from "./HomeFeaturedProducts.module.css";
export default function HomeFeaturedProducts({products=[],user=null,status="ready"}){
 const visible=(Array.isArray(products)?products:[]).filter(p=>Number(p.stock_quantity)>0).slice(0,3);
 return <section className={styles.section} aria-labelledby="home-featured-title">
  <div className={styles.heading}><h2 id="home-featured-title">À découvrir</h2><Link href="/shop">Voir tout <span aria-hidden="true">→</span></Link></div>
  {visible.length?<div className={"home-featured-grid "+styles.grid}>{visible.map(p=><ProductCard key={p.id} p={p} user={user} compact/>)}</div>:
   <div className={styles.empty} role="status"><strong>{status==="error"?"Les produits ne sont pas disponibles pour le moment.":"Aucun produit disponible pour le moment."}</strong><Link href="/shop">Consulter le catalogue</Link></div>}
 </section>;
}
