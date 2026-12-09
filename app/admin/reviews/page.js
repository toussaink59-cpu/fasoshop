"use client";

import { useState, useEffect, useCallback } from "react";
import { useToast } from "@/lib/toast";
import { useRouter } from "next/navigation";
import Link from "next/link";
import "../../dashboard.css";

// P2-13 : moderation des avis avec pagination
export default function AdminReviewsPage() {
  const router = useRouter();
  const [reviews, setReviews] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async (p) => {
    setLoading(true);
    const res = await fetch("/api/admin/reviews?page=" + p + "&limit=25");
    if (res.status === 401 || res.status === 403) {
      router.push("/login");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setReviews(data.reviews || []);
      setPagination(data.pagination || null);
    }
    setLoading(false);
  }, [router]);

  useEffect(() => { load(page); }, [page, load]);

  async function handleDelete(id) {
    if (!window.confirm("Supprimer cet avis ?")) return;
    setBusyId(id);
    const res = await fetch("/api/admin/reviews/" + id, { method: "DELETE" });
    setBusyId(null);
    if (res.ok) load(page);
  }


  return (
    <div style={{ padding: "24px", maxWidth: "1200px", margin: "0 auto" }}>
      <div style={{ marginBottom: "24px" }}>
        <Link href="/admin/dashboard" style={{ color: "#666", textDecoration: "none", fontSize: "14px" }}>
          ← Retour au dashboard
        </Link>
        <h1 style={{ margin: "12px 0 0", fontSize: "24px", fontWeight: 700 }}>
          Modération des avis ({pagination ? pagination.total : reviews.length})
        </h1>
      </div>

      {loading ? (
        <div style={{ padding: "40px", textAlign: "center", color: "#666" }}>Chargement…</div>
      ) : reviews.length === 0 ? (
        <div style={{ padding: "40px", textAlign: "center", background: "#f9f9f9", borderRadius: "8px" }}>
          <p style={{ color: "#666" }}>Aucun avis pour l'instant</p>
        </div>
      ) : (
        <div className="pro-table-wrap">
          <table className="pro-table">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Client</th>
                <th>Note</th>
                <th>Commentaire</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {reviews.map((r) => (
                <tr key={r.id}>
                  {/* Dashboards KIMOXA - TABLE-1 : systeme pro-table + data-label,
                      identique aux autres tableaux admin. Colonne Produit placee
                      en premier : elle sert de titre de carte sur mobile. */}
                  <td className="cell-title">
                    <span>
                      <span className="cell-main">{r.product_name}</span>
                      <span className="cell-muted" style={{ display: "block" }}>{r.shop_name}</span>
                    </span>
                  </td>
                  <td data-label="Client">
                    <span>
                      <span className="cell-main">{r.buyer_name}</span>
                      <span className="cell-muted" style={{ display: "block" }}>{r.buyer_email}</span>
                    </span>
                  </td>
                  <td data-label="Note">
                    <span style={{ color: "var(--gold-500, #f59e0b)", fontWeight: 700, whiteSpace: "nowrap" }} aria-label={`${Number(r.rating)} sur 5`}>
                      {"★".repeat(Number(r.rating))}{"☆".repeat(5 - Number(r.rating))}
                    </span>
                  </td>
                  <td data-label="Commentaire" style={{ maxWidth: 320 }}>{r.comment || "—"}</td>
                  <td className="cell-muted" data-label="Date">
                    {new Date(r.created_at).toLocaleDateString("fr-FR")}
                  </td>
                  <td className="cell-actions" data-label="Action">
                    <button className="btn btn-danger" disabled={busyId === r.id} onClick={() => handleDelete(r.id)}>
                      {busyId === r.id ? "..." : "Supprimer"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination && (pagination.totalPages || 0) > 1 && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 16 }}>
          <button className="btn btn-ghost" disabled={!pagination.hasPrev || loading} onClick={() => setPage(Math.max(1, page - 1))}>← Précédent</button>
          <span style={{ fontSize: "0.85rem", color: "#666" }}>
            Page {pagination.page} sur {pagination.totalPages} · {pagination.total} avis
          </span>
          <button className="btn btn-ghost" disabled={!pagination.hasNext || loading} onClick={() => setPage(page + 1)}>Suivant →</button>
        </div>
      )}
    </div>
  );
}
