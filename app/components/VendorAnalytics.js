"use client";

import { useEffect, useState } from "react";
import {
  ShoppingCartIcon, CheckCircleIcon, TruckIcon, WalletIcon,
  BarChartIcon, CreditCardIcon, PieChartIcon, LockIcon, ClockIcon,
} from "@/app/components/Icons";

const fmt = (n) => Number(n || 0).toLocaleString("fr-FR");

function AreaChart({ series }) {
  const W = 600, H = 190, P = 26;
  const values = series.map((s) => Number(s.gross) || 0);
  const max = Math.max(...values, 1);
  const stepX = series.length > 1 ? (W - P * 2) / (series.length - 1) : 0;
  const pts = values.map((v, i) => [P + i * stepX, H - P - (v / max) * (H - P * 2)]);
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${(P + (series.length - 1) * stepX).toFixed(1)},${H - P} L${P},${H - P} Z`;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Évolution du chiffre d'affaires sur 7 jours">
        <path d={area} fill="rgba(230,166,35,0.14)" />
        <path d={line} fill="none" stroke="#e6a623" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="4" fill="#e6a623" stroke="#fff" strokeWidth="1.5" />
        ))}
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.7rem", color: "var(--ink-400,#888)", padding: "0 8px" }}>
        {series.map((s) => (
          <span key={s.date}>{new Date(s.date).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}</span>
        ))}
      </div>
    </div>
  );
}

function Donut({ segments, total }) {
  const R = 54, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <svg viewBox="0 0 140 140" style={{ width: 160, height: 160 }} role="img" aria-label="Répartition des commandes">
      <circle cx="70" cy="70" r={R} fill="none" stroke="#f0ede6" strokeWidth="18" />
      {total > 0 && segments.filter((s) => s.value > 0).map((s, i) => {
        const frac = s.value / total;
        const dash = frac * C;
        const off = -acc * C;
        acc += frac;
        return (
          <circle key={i} cx="70" cy="70" r={R} fill="none" stroke={s.color} strokeWidth="18"
            strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={off}
            transform="rotate(-90 70 70)" />
        );
      })}
      <text x="70" y="66" textAnchor="middle" fontSize="24" fontWeight="800" fill="#222">{total}</text>
      <text x="70" y="86" textAnchor="middle" fontSize="11" fill="#888">commandes</text>
    </svg>
  );
}

const LegendDot = ({ color }) => (
  <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: color, marginRight: 6, verticalAlign: "middle" }} />
);

export default function VendorAnalytics({ pendingOrders = 0 } = {}) {
  const [earnings, setEarnings] = useState(null);
  const [series, setSeries] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadAnalytics() {
      try {
        const responses = await Promise.all([
          fetch("/api/vendor/earnings"),
          fetch("/api/vendor/earnings/series?days=7"),
          fetch("/api/vendor/orders"),
        ]);
        const payloads = await Promise.all(responses.map(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Une partie des statistiques est indisponible.");
          return data;
        }));
        const [e, s, o] = payloads;
        if (!e.earnings || !Array.isArray(s.series) || !Array.isArray(o.items)) {
          throw new Error("Les statistiques reçues sont incomplètes. Réessayez plus tard.");
        }
        if (!active) return;
        setEarnings(e.earnings);
        setSeries(s.series);
        setItems(o.items);
      } catch (err) {
        if (active) setLoadError(err.message || "Impossible de charger les statistiques.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadAnalytics();
    return () => { active = false; };
  }, []);

  if (loading) return <section className="va-section"><div className="va-empty" role="status">Chargement des statistiques…</div></section>;
  if (loadError || !earnings) return <section className="va-section"><div className="error-box" role="alert">{loadError || "Statistiques momentanément indisponibles."}</div></section>;

  const totalGross = Number(earnings?.total_gross || 0);
  const totalCommission = Number(earnings?.total_commission || 0);
  const held = Number(earnings?.held_amount || 0);
  // Solde réellement retirable : libéré, hors retrait déjà demandé et hors suspension (retour/litige).
  const released = Number(earnings?.available_amount ?? earnings?.released_amount ?? 0);
  const frozen = Number(earnings?.frozen_amount || 0);
  const requested = Number(earnings?.requested_amount || 0);
  const paid = Number(earnings?.paid_amount || 0);

  const byOrder = new Map();
  for (const it of items) { if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, it.delivery_status); }
  const statuses = [...byOrder.values()];
  const countPrep = statuses.filter((s) => s === "preparation").length;
  const countShip = statuses.filter((s) => s === "shipped").length;
  const countDel = statuses.filter((s) => s === "delivered").length;
  const totalOrders = statuses.length;
  const hasRecentSales = series.some((s) => s.gross > 0);

  const kpis = [
    { Icon: ShoppingCartIcon, label: "Commandes reçues", value: fmt(totalOrders) },
    ...(Number(pendingOrders) > 0 ? [{ Icon: ClockIcon, label: "En attente de paiement", value: fmt(pendingOrders) }] : []),
    { Icon: CheckCircleIcon, label: "Livrées", value: fmt(countDel) },
    { Icon: TruckIcon, label: "En livraison", value: fmt(countShip) },
    { Icon: WalletIcon, label: "Chiffre d'affaires", value: `${fmt(totalGross)} FCFA` },
    { Icon: BarChartIcon, label: "Commissions (8%)", value: `${fmt(totalCommission)} FCFA` },
    { Icon: CreditCardIcon, label: "Solde disponible", value: `${fmt(released)} FCFA` },
    ...(requested > 0 ? [{ Icon: ClockIcon, label: "Retrait demandé", value: `${fmt(requested)} FCFA` }] : []),
    ...(frozen > 0 ? [{ Icon: ClockIcon, label: "Suspendu (retour/litige)", value: `${fmt(frozen)} FCFA` }] : []),
  ];

  return (
    <section className="va-section">
      <div className="va-kpi-grid">
        {kpis.map((k) => {
          const { Icon } = k;
          return (
            <div className="va-kpi" key={k.label}>
              <div className="icon" style={{ color: "var(--gold-600)" }}><Icon size={22} /></div>
              <div className="value">{k.value}</div>
              <div className="label">{k.label}</div>
            </div>
          );
        })}
      </div>

      <div className="va-card va-escrow-row" style={{ display: "flex", gap: 18, flexWrap: "wrap", justifyContent: "space-between", fontSize: "0.9rem" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><LockIcon size={14} /> Séquestrés : <strong>{fmt(held)} FCFA</strong></span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><CheckCircleIcon size={14} /> À retirer : <strong>{fmt(released)} FCFA</strong></span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><CreditCardIcon size={14} /> Déjà payés : <strong>{fmt(paid)} FCFA</strong></span>
      </div>

      <div className="va-row">
        <div className="va-card">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><BarChartIcon size={18} /> Évolution du chiffre d'affaires (7 jours)</h3>
          {hasRecentSales ? (
            <AreaChart series={series} />
          ) : (
            <div className="va-empty">
              <div style={{ display: "flex", justifyContent: "center", color: "var(--ink-400)" }}><BarChartIcon size={40} /></div>
              <p>Aucune vente sur les 7 derniers jours.</p>
              <p style={{ fontSize: "0.75rem", marginTop: 4 }}>Vos ventes récentes apparaîtront ici.</p>
            </div>
          )}
        </div>

        <div className="va-card va-center" style={{ textAlign: "center" }}>
          <h3 style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}><PieChartIcon size={18} /> Répartition des commandes</h3>
          {totalOrders > 0 ? (
            <>
              <Donut
                total={totalOrders}
                segments={[
                  { value: countDel, color: "#16a34a" },
                  { value: countShip, color: "#2563eb" },
                  { value: countPrep, color: "#f59e0b" },
                ]}
              />
              <div className="va-legend" style={{ display: "flex", justifyContent: "center", gap: 12, fontSize: "0.75rem", flexWrap: "wrap" }}>
                <span><LegendDot color="#16a34a" />Livrées ({countDel})</span>
                <span><LegendDot color="#2563eb" />En livraison ({countShip})</span>
                <span><LegendDot color="#f59e0b" />En attente ({countPrep})</span>
              </div>
            </>
          ) : (
            <div className="va-empty">
              <div style={{ display: "flex", justifyContent: "center", color: "var(--ink-400)" }}><PieChartIcon size={40} /></div>
              <p>Aucune commande pour l'instant.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
