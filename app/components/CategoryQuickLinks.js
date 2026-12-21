import Link from "next/link";
import styles from "./CategoryQuickLinks.module.css";
export default function CategoryQuickLinks({categories=[]}){
 const available=categories.filter(c=>Number(c.product_count)>0).slice(0,5);
 return <nav className={styles.section} aria-label="Catégories disponibles">
  <div className={styles.heading}><h2>Catégories</h2><Link href="/shop">Tout voir <span aria-hidden="true">→</span></Link></div>
  <div className={styles.track}>
   <Link href="/shop" className={styles.item}><span className={styles.icon} aria-hidden="true">▦</span><span className={styles.label}>Tout</span></Link>
   {available.map(c=><Link key={c.id} href={"/shop?category="+encodeURIComponent(c.slug)} className={styles.item}><span className={styles.icon} aria-hidden="true">{c.emoji||"•"}</span><span className={styles.label}>{c.name}</span></Link>)}
  </div>
 </nav>;
}
