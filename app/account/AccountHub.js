import Link from "next/link";
import {
  PackageIcon, TruckIcon, CheckCircleIcon, RotateCcwIcon,
  HeartIcon, MapPinIcon, MessageIcon, ChevronRightIcon, AlertTriangleIcon,
} from "@/app/components/Icons";
import styles from "./AccountHub.module.css";

const ORDER_STEPS = [
  { href: "/orders?status=preparation", label: "En préparation", Icon: PackageIcon },
  { href: "/orders?status=shipped", label: "Expédiées", Icon: TruckIcon },
  { href: "/orders?status=delivered", label: "Livrées", Icon: CheckCircleIcon },
  { href: "/retours", label: "Retours", Icon: RotateCcwIcon },
];

const SHORTCUTS = [
  { href: "/favoris", label: "Favoris", Icon: HeartIcon },
  { href: "/account/addresses", label: "Adresses", Icon: MapPinIcon },
  { href: "/messages", label: "Messages", Icon: MessageIcon },
  { href: "/faq", label: "Aide", Icon: AlertTriangleIcon },
];

function Row({ items }) {
  return (
    <ul className={styles.row}>
      {items.map(({ href, label, Icon }) => (
        <li key={href}>
          <Link href={href} className={styles.item}>
            <Icon size={22} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function AccountHub() {
  return (
    <div className={styles.hub}>
      <section className={styles.card} aria-label="Mes commandes">
        <div className={styles.head}>
          <h2>Mes commandes</h2>
          <Link href="/orders">Tout voir <ChevronRightIcon size={14} aria-hidden="true" /></Link>
        </div>
        <Row items={ORDER_STEPS} />
      </section>
      <section className={styles.card} aria-label="Raccourcis">
        <Row items={SHORTCUTS} />
      </section>
    </div>
  );
}
