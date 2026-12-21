"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { getCart, cartCount } from "@/lib/cart";
import { HomeIcon, SearchIcon, ShoppingCartIcon, MessageIcon, UserIcon, ShoppingBagIcon, PercentIcon } from "@/app/components/Icons";

export default function BottomNav({ user, variant = "default" }) {
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const update = () => setCount(cartCount(getCart()));
    update();
    window.addEventListener("fasoshop-cart-updated", update);
    return () => window.removeEventListener("fasoshop-cart-updated", update);
  }, []);

  useEffect(() => {
    if (!user) { setUnread(0); return; }
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/conversations/unread-count");
        if (!res.ok) return;
        const data = await res.json();
        if (alive) setUnread(data.unread || 0);
      } catch {}
    };
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [user]);

  const accountHref = !user ? "/login" : user.role === "vendor" ? "/vendor/dashboard" : user.role === "admin" ? "/admin/dashboard" : "/account";

  const accountMatch = (p) => ["/login", "/orders", "/account", "/vendor/dashboard", "/admin/dashboard"].some((h) => p === h || p.startsWith(h + "/"));
  const defaultItems = [
    { href: "/", label: "Accueil", Icon: HomeIcon, match: (p) => p === "/" },
    { href: "/shop", label: "Catégories", Icon: SearchIcon, match: (p) => p.startsWith("/shop") },
    { href: "/cart", label: "Panier", Icon: ShoppingCartIcon, match: (p) => p.startsWith("/cart"), badge: count },
    { href: "/messages", label: "Messages", Icon: MessageIcon, match: (p) => p.startsWith("/messages"), badge: unread },
    { href: accountHref, label: "Compte", Icon: UserIcon, match: accountMatch },
  ];
  const homepageItems = [
    { href: "/", label: "Accueil", Icon: HomeIcon, match: (p) => p === "/" },
    { href: "/#categories", label: "Catégories", Icon: SearchIcon, match: () => false },
    { href: "/shop", label: "Boutique", Icon: ShoppingBagIcon, match: (p) => p.startsWith("/shop"), featured: true },
    { href: "/shop?deals=1", label: "Offres", Icon: PercentIcon, match: () => false },
    { href: accountHref, label: "Compte", Icon: UserIcon, match: accountMatch },
  ];
  const items = variant === "homepage" ? homepageItems : defaultItems;

  return (
    <nav className={variant === "homepage" ? "bottom-nav bottom-nav-home" : "bottom-nav"} aria-label="Navigation principale">
      {items.map((item) => {
        const active = item.match(pathname);
        const { Icon } = item;
        return (
          <Link
            key={item.label}
            href={item.href}
            className={`bottom-nav-item ${item.href === "/cart" || item.featured ? "bottom-nav-item-primary " : ""}${active ? "is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <span className="bottom-nav-icon" style={{ position: "relative" }}>
              <Icon size={22} />
              {item.badge > 0 && <span className="bottom-nav-badge">{item.badge > 9 ? "9+" : item.badge}</span>}
            </span>
            <span className="bottom-nav-label">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
