"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { addToCart, getCart, cartCount } from "@/lib/cart";
import PriceDisplay, { hasDiscount, discountPercent } from "@/app/components/PriceDisplay";
import { HeartIcon, BadgeCheckIcon, StarIcon, PackageIcon, CheckCircleIcon, ShoppingCartIcon } from "@/app/components/Icons";

const CONDITION_LABELS = { neuf: "Neuf", quasi_neuf: "Quasi neuf", occasion: "Occasion" };
const CONDITION_COLORS = { neuf: "var(--gold-600)", quasi_neuf: "#6b7280", occasion: "var(--bissap-600)" };

// Un seul point de vérité pour savoir si un produit doit être affiché/achetable.
// Utilisé aussi par HomeFeed / ShopClient pour que les compteurs "N produits"
// correspondent exactement au nombre de cartes réellement rendues.
// Audit KIMOXA - correctif PC-4 / UX-1.
export function isPurchasable(p) {
  return Number(p?.stock_quantity) > 0;
}

export function Stars({ rating }) {
  const rounded = Math.round(Number(rating) || 0);
  return (
    <span className="stars" aria-label={`${rating} sur 5`} style={{ display: "inline-flex", gap: 1 }}>
      {Array.from({ length: 5 }).map((_, i) => (
        <StarIcon key={i} size={14} style={{ color: i < rounded ? "var(--gold-500)" : "#d4d4d4" }} />
      ))}
    </span>
  );
}

export default function ProductCard({ p, user, compact = false }) {
  const router = useRouter();

  const [favorited, setFavorited] = useState(Boolean(p.is_favorited));
  const [favBusy, setFavBusy] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  // Garde-fou défensif : les listes parentes filtrent déjà via isPurchasable(),
  // mais on ne rend jamais une carte "achetable" pour un produit en rupture.
  if (!isPurchasable(p)) return null;

  async function handleFav(e) {
    e.preventDefault();
    if (!user) {
      router.push("/login");
      return;
    }
    setFavBusy(true);
    if (favorited) {
      await fetch(`/api/favorites/${p.id}`, { method: "DELETE" });
      setFavorited(false);
    } else {
      await fetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: p.id }),
      });
      setFavorited(true);
    }
    setFavBusy(false);
  }

  function handleAdd() {
    addToCart(p);
    cartCount(getCart());
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1200);
  }

  return (
    <div className={`product-card shop-card ${compact ? "shop-card-compact" : ""}`}>
      <button
        className={`shop-card-fav ${favorited ? "shop-card-fav-active" : ""}`}
        onClick={handleFav}
        disabled={favBusy}
        aria-label={favorited ? "Retirer des favoris" : "Ajouter aux favoris"}
        title={favorited ? "Retirer des favoris" : "Ajouter aux favoris"}
      >
        <HeartIcon size={20} style={{ fill: favorited ? "#e53935" : "none" }} />
      </button>

      <Link href={`/shop/${p.id}`} style={{ textDecoration: "none", color: "inherit" }}>
        <div className="shop-card-image-wrap">
          <div className="shop-card-badges">
            {hasDiscount(p) && <span className="badge-discount">-{discountPercent(p)}%</span>}
            {p.is_sponsored ? (
              <span className="shop-card-badge-sponsored">Sponsorisé</span>
            ) : p.isNew ? (
              <span className="shop-card-badge-new">Nouveau</span>
            ) : null}
          </div>
          {p.images && p.images.length > 0 ? (
            <Image
              src={p.images[0]}
              alt={p.name}
              width={400}
              height={400}
              sizes={compact ? "(max-width: 767px) 30vw, 220px" : "(max-width: 700px) 50vw, 220px"}
              className="shop-card-image"
              loading="lazy"
            />
          ) : (
            <div className="shop-card-image shop-card-image-placeholder" style={{ display: "flex", alignItems: "center", justifyContent: "center", color: "#999" }}>
              <PackageIcon size={48} />
            </div>
          )}
        </div>
        <div className="name shop-card-name">{p.name}</div>
      </Link>

      <span
        className="shop-card-condition"
        style={{ background: CONDITION_COLORS[p.condition] || "var(--gold-600)" }}
      >
        {CONDITION_LABELS[p.condition] || "Neuf"}
      </span>

      <div className="shop-card-shop-row">
        <span className="shop">{p.shop_name || p.shopName || "Kimoxa"}</span>
        {p.shop_verified === true && (
          <span className="shop-card-verified" title="Identité du vendeur vérifiée" aria-label="Identité du vendeur vérifiée" style={{ color: "#2563eb", display: "inline-flex", alignItems: "center" }}>
            <BadgeCheckIcon size={16} />
          </span>
        )}
      </div>

      {Number(p.review_count) > 0 && (
        <div className="shop-card-rating">
          <Stars rating={p.avg_rating} />
          <span className="shop-card-rating-count">({p.review_count})</span>
        </div>
      )}

      <PriceDisplay product={p} />

      {/* Ce bouton n'est jamais rendu en rupture de stock : isPurchasable() court-circuite
          le composant avant ce point (voir plus haut). Audit KIMOXA - correctif PC-4. */}
      <button className={compact ? "btn btn-primary shop-card-add shop-card-add-compact" : "btn btn-primary shop-card-add"} onClick={handleAdd} aria-label={compact ? (justAdded ? "Produit ajouté au panier" : "Ajouter " + p.name + " au panier") : undefined}>
        {justAdded ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><CheckCircleIcon size={16} />{compact ? null : " Ajouté"}</span> : compact ? <ShoppingCartIcon size={16} aria-hidden="true" /> : "Ajouter au panier"}
      </button>
    </div>
  );
}
