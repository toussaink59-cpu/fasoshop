
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { getCart, cartCount } from "@/lib/cart";
import {
  HomeIcon,
  SearchIcon,
  ShoppingCartIcon,
  MessageIcon,
  UserIcon,
  ShoppingBagIcon,
  PercentIcon,
} from "@/app/components/Icons";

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
    const timer = setInterval(load, 30000);
    return () => { alive = false; clearInterval(timer); };
  }, [user]);

  const accountHref = !user ? "/login" : user.role === "vendor" ? "/vendor/dashboard" : user.role === "admin" ? "/admin/dashboard" : "/account";
  const accountMatch = (path) => ["/login", "/orders", "/account", "/vendor/dashboard", "/admin/dashboard"].some((root) => path === root || path.startsWith(root + "/"));

  const defaultItems = [
    { href: "/", label: "Accueil", Icon: HomeIcon, match: (path) => path === "/" },
    { href: "/shop", label: "Catégories", Icon: SearchIcon, match: (path) => path.startsWith("/shop") },
    { href: "/cart", label: "Panier", Icon: ShoppingCartIcon, match: (path) => path.startsWith("/cart"), badge: count },
    { href: "/messages", label: "Messages", Icon: MessageIcon, match: (path) => path.startsWith("/messages"), badge: unread },
    { href: accountHref, label: "Compte", Icon: UserIcon, match: accountMatch },
  ];

  const homepageItems = [
    { href: "/", label: "Accueil", Icon: HomeIcon, match: (path) => path === "/" },
    { href: "/#categories", label: "Catégories", Icon: SearchIcon, match: () => false },
    { href: "/shop", label: "Boutique", Icon: ShoppingBagIcon, match: (path) => path.startsWith("/shop"), center: true },
    { href: "/shop?deals=1", label: "Offres", Icon: PercentIcon, match: () => false },
    { href: accountHref, label: "Compte", Icon: UserIcon, match: accountMatch },
  ];

  const items = variant === "homepage" ? homepageItems : defaultItems;

  return (
    <nav className="bottom-nav" aria-label="Navigation principale">
      {items.map((item) => {
        const active = item.match(pathname);
        const Icon = item.Icon;
        const className = "bottom-nav-item" + (active ? " is-active" : "") + (item.center ? " is-center-action" : "");
        return (
          <Link key={item.label} href={item.href} className={className} aria-current={active ? "page" : undefined}>
            <span className="bottom-nav-icon" style={{ position: "relative", display: "inline-flex" }}>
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
