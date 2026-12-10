"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangleIcon, CheckCircleIcon, ClockIcon } from "@/app/components/Icons";
import KimoxaLogo from "@/app/components/KimoxaLogo";
import AdminBottomNav from "@/app/components/AdminBottomNav";
import "../../dashboard.css";

const fmtDate = (value) => value ? new Date(value).toLocaleString("fr-FR") : "—";
const fmtAmount = (value) => `${Number(value || 0).toLocaleString("fr-FR")} FCFA`;

export default function AdminDisputesPage() {
  const router = useRouter();
  const [disputes, setDisputes] = useState([]);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/disputes");
      if (res.status === 401 || res.status === 403) { router.push("/login"); return; }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible de charger les litiges.");
      setDisputes(data.disputes || []);
    } catch (err) {
      setError(err.message || "Impossible de charger les litiges.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function act(disputeId, action) {
    setError("");
    setMessage("");
    setSavingId(disputeId);
    try {
      const res = await fetch(`/api/admin/disputes/${disputeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, notes: notes[disputeId] || "" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action impossible.");
      setMessage("Litige mis à jour.");
      await load();
    } catch (err) {
      setError(err.message || "Action impossible.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div>
      <div className="dash-topbar">
        <div className="dash-topbar-brand"><KimoxaLogo light size={20} /><span className="dash-topbar-role">Admin</span></div>
        <div className="dash-topbar-actions"><Link href="/admin/dashboard" className="tb-link">Dashboard</Link></div>
      </div>
      <div className="woven-strip" />
      <div className="dash-wrap">
        <div className="dash-head">
          <div>
            <Link href="/admin/dashboard" style={{ color: "var(--text-muted)", textDecoration: "none", fontSize: "0.85rem" }}>← Retour au dashboard</Link>
            <h1 className="dash-title" style={{ marginTop: 8 }}>Signalements et litiges</h1>
            <p className="dash-sub">Un litige ouvert bloque les reversements liés à la commande. Aucun remboursement automatique n'est déclenché ici.</p>
          </div>
        </div>
        {error && <div className="error-box">{error}</div>}
        {message && <div className="success-box">{message}</div>}
        {loading ? <div className="skeleton" /> : disputes.length === 0 ? (
          <div className="empty-block"><CheckCircleIcon size={42} /><p>Aucun litige en attente.</p></div>
        ) : disputes.map((d) => (
          <div className="panel" key={d.id} style={{ marginBottom: 14 }}>
            <div className="panel-body">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <strong>Commande #{d.order_id} · {d.shop_name}</strong>
                  <p className="cell-muted" style={{ margin: "4px 0" }}>{d.buyer_name} · {d.buyer_email}</p>
                </div>
                <span className="status-pill status-pending">{d.status === "refund_pending" ? "Remboursement à traiter" : d.status === "under_review" ? "En examen" : "Nouveau"}</span>
              </div>
              <p style={{ whiteSpace: "pre-wrap", margin: "12px 0" }}>{d.reason}</p>
              <div className="cell-muted" style={{ fontSize: "0.8rem" }}>
                Signalé le {fmtDate(d.created_at)} · Solde : {fmtAmount(d.payout_amount)} · Statut : {d.payout_status || "—"}
                {d.auto_release_at && <> · Échéance 72 h : {fmtDate(d.auto_release_at)}</>}
              </div>
              {d.admin_notes && <p style={{ fontSize: "0.85rem" }}>Dernière note : {d.admin_notes}</p>}
              <textarea
                rows={2}
                maxLength={1200}
                value={notes[d.id] || ""}
                onChange={(e) => setNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                placeholder="Note administrative obligatoire pour autoriser le versement ou signaler un remboursement à traiter…"
                style={{ width: "100%", marginTop: 12 }}
              />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                <button className="btn btn-ghost" disabled={savingId === d.id} onClick={() => act(d.id, "under_review")}>
                  <ClockIcon size={16} /> Prendre en charge
                </button>
                <button className="btn btn-ghost" disabled={savingId === d.id} onClick={() => act(d.id, "refund_pending")}>
                  <AlertTriangleIcon size={16} /> Remboursement à traiter
                </button>
                <button className="btn btn-primary" disabled={savingId === d.id} onClick={() => act(d.id, "release_seller")}>
                  <CheckCircleIcon size={16} /> Clore et autoriser le reversement
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <AdminBottomNav />
    </div>
  );
}
