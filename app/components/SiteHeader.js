"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import * as Sentry from "@sentry/nextjs";
import { getCart, cartCount } from "@/lib/cart";
import SideMenu from "@/app/components/SideMenu";
import SearchBar from "@/app/components/SearchBar";
import NotificationBell from "@/app/components/NotificationBell";
import KimoxaLogo from "@/app/components/KimoxaLogo";
import homeHeaderStyles from "./HomepageHeader.module.css";
import { MenuIcon, UserIcon, ShoppingCartIcon, HeartIcon } from "@/app/components/Icons";

export default function SiteHeader({ initialUser, categories = [], searchValue = "", showSearch = true, showNotifications = false, homepage = false }) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartCountValue, setCartCountValue] = useState(0);
  const hamburgerRef = useRef(null);

  function closeMenu() {
    setMenuOpen(false);
    hamburgerRef.current?.focus();
  }

  // Rattache les erreurs à un identifiant opaque (jamais d'e-mail ni de nom)
  // pour que Sentry compte les utilisateurs impactés.
  useEffect(() => {
    Sentry.setUser(user?.id ? { id: String(user.id) } : null);
  }, [user?.id]);

  useEffect(() => {
    const update = () => setCartCountValue(cartCount(getCart()));
    update();
    window.addEventListener("fasoshop-cart-updated", update);
    return () => window.removeEventListener("fasoshop-cart-updated", update);
  }, []);

  function accountLink() {
    if (!user) return "/login";
    if (user.role === "vendor") return "/vendor/dashboard";
    if (user.role === "admin") return "/admin/dashboard";
    return "/account";
  }

  async function handleDesktopLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/");
  }

  return (
    <>
      <header className={homepage ? "site-header site-header-home" : "site-header"}>
        {homepage ? (
          <div className={homeHeaderStyles.homeHeaderRow}>
            <button className={homeHeaderStyles.menuButton} onClick={() => setMenuOpen(true)} aria-label="Ouvrir le menu" aria-expanded={menuOpen} aria-haspopup="dialog" ref={hamburgerRef} type="button">
              <MenuIcon size={22} />
            </button>
            <Link href="/" className={homeHeaderStyles.homeLogo} aria-label="Kimoxa — accueil">
              <KimoxaLogo size={30} />
            </Link>
            <div className={homeHeaderStyles.homeActions}>
              {showNotifications && <NotificationBell inline />}
              <Link href="/cart" className={homeHeaderStyles.iconButton} aria-label={"Panier" + (cartCountValue > 0 ? ", " + cartCountValue + " article(s)" : "")}>
                <ShoppingCartIcon size={21} />
                {cartCountValue > 0 && <span className="site-header-badge">{cartCountValue > 9 ? "9+" : cartCountValue}</span>}
              </Link>
            </div>
          </div>
        ) : (
          <div className="site-header-row">

          <Link href="/" className="site-header-logo" aria-label="Kimoxa — accueil">
            <KimoxaLogo size={24} />
          </Link>

          {showSearch && (
            <div className="site-header-search-compact">
              <SearchBar initialValue={searchValue} />
            </div>
          )}

          <div className="site-header-desktop-actions">
            <Link href="/devenir-vendeur" className="btn-header-link">Devenir vendeur</Link>
            {/* Audit KIMOXA - correctif UX-3 : la Wishlist n'était accessible
                depuis aucun point du header desktop, alors que le bouton
                favori existe sur chaque carte produit. */}
            <Link href="/favoris" className="btn-header-link">
              <HeartIcon size={16} style={{ marginRight: 6 }} />
              Favoris
            </Link>
            {user ? (
              <>
                <Link href={accountLink()} className="btn-header-link">
                  <UserIcon size={16} style={{ marginRight: 6 }} />
                  Bonjour, {user.full_name?.split(" ")[0]}
                </Link>
                <button className="btn-header-link" onClick={handleDesktopLogout}>Déconnexion</button>
              </>
            ) : (
              <Link href="/login" className="btn-header-link">
                <UserIcon size={16} style={{ marginRight: 6 }} />
                Compte
              </Link>
            )}
          </div>

          <div className="site-header-actions">
            <button
              className="site-header-icon-btn site-header-hamburger"
              onClick={() => setMenuOpen(true)}
              aria-label="Ouvrir le menu"
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
              ref={hamburgerRef}
            >
              <MenuIcon size={22} />
            </button>

            <Link href={accountLink()} className="site-header-icon-btn site-header-account" aria-label="Compte">
              <UserIcon size={22} />
            </Link>

            {/* Audit KIMOXA - correctif UX-3 : icône Wishlist mobile,
                à côté du compte et du panier (déjà présents ici). Masquée
                dès 768px car le lien texte "Favoris" desktop la remplace
                (voir .site-header-desktop-actions plus haut). */}
            <Link href="/favoris" className="site-header-icon-btn site-header-favoris-mobile" aria-label="Favoris">
              <HeartIcon size={22} />
            </Link>

            {showNotifications && <NotificationBell inline />}
            <Link href="/cart" className="site-header-icon-btn" aria-label="Panier">
              <ShoppingCartIcon size={22} />
              {cartCountValue > 0 && (
                <span className="site-header-badge">{cartCountValue > 9 ? "9+" : cartCountValue}</span>
              )}
            </Link>
          </div>
          </div>
        )}
      </header>

      <SideMenu
        open={menuOpen}
        onClose={closeMenu}
        user={user}
        categories={categories}
        onLogout={() => setUser(null)}
      />
    </>
  );
}
