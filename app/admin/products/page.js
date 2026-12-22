"use client";

import { PackageIcon, AlertTriangleIcon, BarChartIcon } from "@/app/components/Icons";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AdminBottomNav from "@/app/components/AdminBottomNav";
import KimoxaLogo from "@/app/components/KimoxaLogo";
import "../../dashboard.css";

export default function AdminProductsPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [shops, setShops] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedShop, setSelectedShop] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [outOnly, setOutOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(20);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async (shopId, lowOnly) => {
    const params = new URLSearchParams();
    if (shopId) params.set("shopId", shopId);
    if (lowOnly) params.set("lowStockOnly", "true");

    const [stockRes, shopsRes] = await Promise.all([
      fetch(`/api/admin/stock?${params.toString()}`),
      fetch("/api/admin/shops"),
    ]);

    if (stockRes.status === 401 || stockRes.status === 403) {
      router.push("/login");
      return;
    }

    const stockData = await stockRes.json();
    const shopsData = await shopsRes.json();
    setProducts(stockData.products || []);
    setShops(shopsData.shops || []);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (!data.user || data.user.role !== "admin") {
          router.push("/login");
          return;
        }
        setUser(data.user);
        loadData("", false);
      });
  }, [loadData, router]);

  function applyFilters(shopId, lowOnly) {
    setSelectedShop(shopId);
    setLowStockOnly(lowOnly);
    setLoading(true);
    loadData(shopId, lowOnly);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const totalStock = products.reduce((sum, p) => sum + p.stock_quantity, 0);
  const lowStockCount = products.filter((p) => p.stock_quantity <= p.low_stock_threshold).length;

  const needle = query.trim().toLowerCase();
  const matches = products.filter((p) =>
    (!outOnly || p.stock_quantity <= 0) &&
    (!needle || [p.name, p.shop_name, p.vendor_name].some((v) => String(v || "").toLowerCase().includes(needle)))
  );
  const visible = matches.slice(0, visibleCount);

  return (
    <div className="shell">
      {/* ===== TOPBAR TEMU ===== */}
      <div className="topbar">
        <div className="brand">
          <KimoxaLogo light size={20} /> <span className="role-tag">Admin</span>
        </div>
        <div className="topbar-actions">
          <Link href="/admin/dashboard" className="topbar-textlink">Tableau de bord</Link>
          <button className="topbar-logout" onClick={handleLogout}>Déconnexion</button>
        </div>
      </div>
      <div className="woven-strip" />

      <div className="vendor-dashboard-wrap">
        <div className="vendor-dashboard-header">
          <h1>Produits</h1>
          <p>{user ? `Connecté en tant que ${user.full_name}` : ""}</p>
        </div>

        {/* Cartes stats (même style que le dashboard) */}
        <div className="vendor-stats-grid">
          <div className="vendor-stat-card">
            <div className="vendor-stat-icon"><PackageIcon size={24} /></div>
            <div className="vendor-stat-value">{totalStock}</div>
            <div className="vendor-stat-label">Unités en stock</div>
          </div>
          <div className="vendor-stat-card">
            <div className="vendor-stat-icon"><AlertTriangleIcon size={24} style={{ color: "var(--bissap-600)" }} /></div>
            <div className="vendor-stat-value" style={{ color: lowStockCount > 0 ? "var(--bissap-600)" : "inherit" }}>
              {lowStockCount}
            </div>
            <div className="vendor-stat-label">Stock faible</div>
          </div>
        </div>

        <div className="ana-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Détail des produits</h2>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <select
                value={selectedShop}
                onChange={(e) => applyFilters(e.target.value, lowStockOnly)}
                style={{ width: "auto" }}
              >
                <option value="">Toutes les boutiques</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

          <input type="search" className="dash-search" value={query} placeholder="Produit, boutique ou vendeur" aria-label="Rechercher un produit"
            onChange={(e) => { setQuery(e.target.value); setVisibleCount(20); }} />

          <div className="seller-tabs" role="group" aria-label="Filtrer par stock">
            {[["all", "Tous"], ["low", "Stock faible"], ["out", "Rupture"]].map(([key, label]) => {
              const active = key === (outOnly ? "out" : lowStockOnly ? "low" : "all");
              return (
                <button key={key} type="button" aria-pressed={active} className={active ? "is-active" : ""}
                  onClick={() => { setOutOnly(key === "out"); setVisibleCount(20); applyFilters(selectedShop, key === "low"); }}>
                  {label}
                </button>
              );
            })}
          </div>

          {loading ? (
            <p style={{ marginTop: 16 }}>Chargement...</p>
          ) : matches.length === 0 ? (
            <div className="empty-state">
              <div className="glyph"><BarChartIcon size={48} style={{ color: "var(--ink-300)" }} /></div>
              <p>Aucun produit ne correspond à ce filtre.</p>
            </div>
          ) : (
            <div className="pro-table-wrap" style={{ marginTop: 16 }}>
            <table className="pro-table">
              <thead>
                <tr>
                  <th>Produit</th>
                  <th>Boutique</th>
                  <th>Vendeur</th>
                  <th>Prix</th>
                  <th>Stock</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  const isLow = p.stock_quantity <= p.low_stock_threshold;
                  return (
                    <tr key={p.id}>
                      <td className="cell-main cell-title">{p.name}</td>
                      <td data-label="Boutique">{p.shop_name}</td>
                      <td data-label="Vendeur">{p.vendor_name}</td>
                      <td className="amount" data-label="Prix">{Number(p.price).toLocaleString("fr-FR")} FCFA</td>
                      <td data-label="Stock">
                        <span className={`badge ${isLow ? "badge-low" : "badge-ok"}`}>
                          {p.stock_quantity} {isLow ? "· faible" : ""}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {matches.length > visible.length && (
              <button type="button" className="btn btn-ghost seller-more" onClick={() => setVisibleCount((n) => n + 20)}>
                Afficher plus ({matches.length - visible.length} restants)
              </button>
            )}
            </div>
          )}
        </div>
      </div>
      <AdminBottomNav />
    </div>
  );
}
