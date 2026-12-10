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
const TYPE_LABELS = { withdrawal: "Rétractation", defect: "Produit défectueux", non_conformity: "Produit non conforme", other: "Autre motif" };

export default function AdminReturnsPage() {
  const router = useRouter();
  const [requests, setRequests] = useState([]), [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true), [savingId, setSavingId] = useState(null);
  const [error, setError] = useState(""), [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/returns");
      if (res.status === 401 || res.status === 403) { router.push("/login"); return; }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible de charger les demandes.");
      setRequests(data.requests || []);
    } catch (err) { setError(err.message || "Impossible de charger les demandes."); }
    finally { setLoading(false); }
  }, [router]);
  useEffect(() => { load(); }, [load]);
  async function act(requestId, action) {
    setError(""); setMessage(""); setSavingId(requestId);
    try {
      const res = await fetch(`/api/admin/returns/${requestId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, notes: notes[requestId] || "" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action impossible.");
      setMessage("Demande mise à jour."); await load();
    } catch (err) { setError(err.message || "Action impossible."); }
    finally { setSavingId(null); }
  }
  return <div>
    <div className="dash-topbar">
      <div className="dash-topbar-brand"><KimoxaLogo light size={20} /><span className="dash-topbar-role">Admin</span></div>
      <div className="dash-topbar-actions"><Link href="/admin/dashboard" className="tb-link">Dashboard</Link><Link href="/admin/disputes" className="tb-link">Litiges</Link></div>
    </div>
    <div className="woven-strip" />
    <div className="dash-wrap">
      <div className="dash-head"><div>
        <Link href="/admin/dashboard" style={{ color: "var(--text-muted)", textDecoration: "none", fontSize: "0.85rem" }}>← Retour au dashboard</Link>
        <h1 className="dash-title" style={{ marginTop: 8 }}>Demandes de rétractation et de retour</h1>
        <p className="dash-sub">Examinez la date de notification de remise et les exceptions applicables. L'acceptation ne déclenche aucun remboursement automatique.</p>
      </div></div>
      {error && <div className="error-box">{error}</div>}{message && <div className="success-box">{message}</div>}
      {loading ? <div className="skeleton" /> : requests.length === 0 ? (
        <div className="empty-block"><CheckCircleIcon size={42} /><p>Aucune demande en attente.</p></div>
      ) : requests.map((r) => <div className="panel" key={r.id} style={{ marginBottom: 14 }}><div className="panel-body">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div><strong>Commande #{r.order_id} · {r.shop_name}</strong><p className="cell-muted" style={{ margin: "4px 0" }}>{r.buyer_name} · {r.buyer_email}</p></div>
          <span className="status-pill status-pending">{r.status === "accepted" ? "Acceptée — suivi requis" : r.status === "under_review" ? "En examen" : "Nouvelle demande"}</span>
        </div>
        <p style={{ margin: "10px 0 4px" }}><strong>{TYPE_LABELS[r.request_type] || r.request_type}</strong></p>
        <p style={{ whiteSpace: "pre-wrap", margin: "4px 0 12px" }}>{r.reason}</p>
        <div className="cell-muted" style={{ fontSize: "0.8rem" }}>
          Notification de remise : {fmtDate(r.handover_notified_at)} · Demande reçue : {fmtDate(r.created_at)}
          <br />Solde vendeur : {fmtAmount(r.payout_amount)} · Statut : {r.payout_status || "—"}
          {r.auto_release_at && <> · Échéance 72 h : {fmtDate(r.auto_release_at)}</>}
        </div>
        {r.admin_notes && <p style={{ fontSize: "0.85rem" }}>Dernière note : {r.admin_notes}</p>}
        <textarea rows={2} maxLength={1200} value={notes[r.id] || ""} onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
          placeholder="Justification administrative obligatoire pour accepter, refuser ou clôturer…" style={{ width: "100%", marginTop: 12 }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <button className="btn btn-ghost" disabled={savingId === r.id} onClick={() => act(r.id, "under_review")}><ClockIcon size={16} /> Prendre en charge</button>
          <button className="btn btn-primary" disabled={savingId === r.id} onClick={() => act(r.id, "accept")}><CheckCircleIcon size={16} /> Accepter</button>
          <button className="btn btn-ghost" disabled={savingId === r.id} onClick={() => act(r.id, "reject")}><AlertTriangleIcon size={16} /> Refuser</button>
          <button className="btn btn-ghost" disabled={savingId === r.id} onClick={() => act(r.id, "close")}>Clôturer</button>
        </div>
      </div></div>)}
    </div><AdminBottomNav />
  </div>;
}
