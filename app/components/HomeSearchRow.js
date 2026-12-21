"use client";

import Link from "next/link";
import SearchBar from "@/app/components/SearchBar";
import { SettingsIcon } from "@/app/components/Icons";
import styles from "./HomeSearchRow.module.css";

export default function HomeSearchRow() {
  return (
    <div className={styles.searchRow}>
      <div className={styles.inner}>
        <SearchBar />
        <Link
          href="/shop?openFilters=1"
          className={styles.filterLink}
          aria-label="Ouvrir les filtres du catalogue"
        >
          <SettingsIcon size={19} aria-hidden="true" />
          <span>Filtres</span>
        </Link>
      </div>
    </div>
  );
}
