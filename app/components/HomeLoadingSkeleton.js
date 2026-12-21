import styles from "./HomeLoadingSkeleton.module.css";

export default function HomeLoadingSkeleton() {
  return (
    <main className={styles.page} role="status" aria-label="Chargement de l’accueil Kimoxa">
      <div className={styles.header}>
        <span className={styles.logo} />
        <span className={styles.icon} />
        <span className={styles.icon} />
      </div>
      <div className={styles.search} />
      <div className={styles.hero}>
        <div className={styles.copy}>
          <span className={styles.lineShort} />
          <span className={styles.lineTitle} />
          <span className={styles.lineTitle} />
          <span className={styles.lineBody} />
          <span className={styles.button} />
        </div>
        <span className={styles.image} />
      </div>
      <div className={styles.categories}>
        {Array.from({ length: 5 }).map((_, index) => (
          <span className={styles.category} key={index} />
        ))}
      </div>
      <div className={styles.sectionTitle} />
      <div className={styles.products}>
        {Array.from({ length: 3 }).map((_, index) => (
          <span className={styles.product} key={index} />
        ))}
      </div>
    </main>
  );
}
