"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircleIcon, XCircleIcon } from "@/app/components/Icons";
import KimoxaLogo from "@/app/components/KimoxaLogo";
import AdminBottomNav from "@/app/components/AdminBottomNav";
import "../../dashboard.css";

const fmtDate = (value) => value ? new Date(value).toLocaleString("fr-FR") : "—";
const operatorLabel = (value) => value === "moov_money" ? "Moov Money" : "Orange Money";

export default function AdminShopChangeRequestsPage() {
  const router = useRouter();
  const [requests, setRequests] = useState([]);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/shop-change-requests");
      if (res.status === 401 || res.status === 403) { router.push("/login"); return; }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible de charger les demandes.");
      setRequests(data.requests || []);
    } catch (err) {
      setError(err.message || "Impossible de charger les demandes.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function decide(id, action) {
    setError("");
    setSuccess("");
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/shop-change-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, adminNote: notes[id] || "" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible de traiter la demande.");
      setSuccess(action === "approve" ? "Modification approuvée et appliquée." : "Demande refusée.");
      await load();
    } catch (err) {
      setError(err.message || "Impossible de traiter la demande.");
    } finally {
      setBusyId(null);
    }
  }

  function valueText(request, value) {
    if (request.change_type === "city") return value?.city || "—";
    return `${operatorLabel(value?.operator)} · ${value?.number || "—"}`;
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
            <h1 className="dash-title" style={{ marginTop: 8 }}>Demandes de modification boutique</h1>
            <p className="dash-sub">Les changements de ville et de coordonnées Mobile Money nécessitent une vérification administrative. Chaque décision est journalisée.</p>
          </div>
        </div>
        {error && <div className="error-box">{error}</div>}
        {success && <div className="success-box">{success}</div>}
        {loading ? <div className="skeleton" /> : requests.length === 0 ? (
          <div className="empty-block"><CheckCircleIcon size={42} /><p>Aucune demande enregistrée.</p></div>
        ) : requests.map((r) => (
          <div className="panel" key={r.id} style={{ marginBottom: 14 }}>
            <div className="panel-body">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <strong>{r.shop_name} · {r.vendor_name}</strong>
                  <p className="cell-muted" style={{ margin: "4px 0" }}>{r.vendor_email} · Demande du {fmtDate(r.created_at)}</p>
                </div>
                <span className={`status-pill ${r.status === "pending" ? "status-pending" : r.status === "approved" ? "status-delivered" : "status-cancelled"}`}>
                  {r.status === "pending" ? "En attente" : r.status === "approved" ? "Approuvée" : "Refusée"}
                </span>
              </div>
              <p style={{ margin: "10px 0 4px" }}><strong>{r.change_type === "city" ? "Ville" : "Coordonnées Mobile Money"}</strong></p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
                <div className="panel" style={{ padding: 12 }}><small>Ancienne valeur</small><p style={{ margin: "6px 0 0", fontWeight: 600 }}>{valueText(r, r.old_value)}</p></div>
                <div className="panel" style={{ padding: 12 }}><small>Nouvelle valeur demandée</small><p style={{ margin: "6px 0 0", fontWeight: 600 }}>{valueText(r, r.new_value)}</p></div>
              </div>
              <p style={{ whiteSpace: "pre-wrap", margin: "12px 0" }}>{r.reason}</p>
              {r.admin_note && <p className="cell-muted">Note précédente : {r.admin_note}</p>}
              {r.status === "pending" && (
                <>
                  <textarea rows={2} maxLength={1000} value={notes[r.id] || ""} onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))} placeholder="Motif de refus (obligatoire pour refuser) ou note de validation…" style={{ width: "100%", marginTop: 10 }} />
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button className="btn btn-danger" disabled={busyId === r.id || (notes[r.id] || "").trim().length < 10} onClick={() => decide(r.id, "reject")}><XCircleIcon size={16} /> Refuser</button>
                    <button className="btn btn-primary" disabled={busyId === r.id} onClick={() => decide(r.id, "approve")}><CheckCircleIcon size={16} /> Approuver et appliquer</button>
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      <AdminBottomNav />
    </div>
  );
}
