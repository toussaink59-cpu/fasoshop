"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import SiteHeader from "@/app/components/SiteHeader";
import BottomNav from "@/app/components/BottomNav";
import EmptyState from "@/app/components/EmptyState";
import { PackageIcon, TruckIcon, CheckCircleIcon, MessageIcon, CreditCardIcon,
  MapPinIcon, SmartphoneIcon, StoreIcon, BadgeCheckIcon, SearchIcon } from "@/app/components/Icons";

const STATUS_LABELS = {
  preparation: "En préparation",
  shipped: "Remise déclarée",
  delivered: "Livrée",
  cancelled: "Annulée",
};

const StatusIcon = ({ status, size = 16 }) => {
  if (status === "preparation") return <PackageIcon size={size} />;
  if (status === "shipped") return <TruckIcon size={size} />;
  if (status === "delivered") return <CheckCircleIcon size={size} />;
  return null;
};

function OrdersContent({ initialUser, categories, initialOrders, initialOrdersError, confirmedId }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paidId = searchParams.get("paid");

  const [orders, setOrders] = useState(Array.isArray(initialOrders) ? initialOrders : []);
  const [contactingKey, setContactingKey] = useState(null);
  const [confirmingKey, setConfirmingKey] = useState(null);
  const [reportingKey, setReportingKey] = useState(null);
  const [reportReason, setReportReason] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [returningKey, setReturningKey] = useState(null);
  const [returnRequestType, setReturnRequestType] = useState("withdrawal");
  const [returnReason, setReturnReason] = useState("");
  const [returnSubmitting, setReturnSubmitting] = useState(false);
  const [payingKey, setPayingKey] = useState(null);
  const [error, setError] = useState("");
  const [orderFilter, setOrderFilter] = useState(() => {
    const s = searchParams.get("status");
    return ["preparation", "shipped", "delivered"].includes(s) ? s : "all";
  });
  const returnedOrder = paidId ? orders.find((o) => String(o.id) === String(paidId)) : null;

  async function handleContact(orderId, shopId) {
    const key = `${orderId}-${shopId}`;
    setError("");
    setContactingKey(key);
    try {
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, shopId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur lors de l'ouverture de la conversation.");
      router.push(`/messages/${data.conversationId}`);
    } catch (err) {
      setError(err.message || "Impossible d'ouvrir la conversation. Réessayez.");
    } finally {
      setContactingKey(null);
    }
  }

  async function handlePay(orderId) {
    setError("");
    setPayingKey(orderId);

    try {
      const res = await fetch(`/api/orders/${orderId}/pay`, { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Erreur lors de l'initiation du paiement.");
        setPayingKey(null);
        return;
      }

      window.location.href = data.paymentUrl;
    } catch {
      setError("Impossible de contacter le service de paiement.");
      setPayingKey(null);
    }
  }

  async function handleConfirmReceipt(orderId, shopId) {
    const key = `${orderId}-${shopId}`;
    setError("");
    setConfirmingKey(key);
    try {
      const res = await fetch(`/api/orders/${orderId}/confirm-receipt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur lors de la confirmation.");

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                subOrders: o.subOrders.map((s) =>
                  s.shopId === shopId ? { ...s, deliveryStatus: "delivered", autoReleaseAt: data.autoReleaseAt || s.autoReleaseAt } : s
                ),
              }
            : o
        )
      );
    } catch (err) {
      setError(err.message || "Impossible de confirmer la réception. Réessayez.");
    } finally {
      setConfirmingKey(null);
    }
  }

  async function handleReportIssue(orderId, shopId) {
    const reason = reportReason.trim();
    if (reason.length < 10) {
      setError("Décrivez le problème en au moins 10 caractères.");
      return;
    }
    setError("");
    setReportSubmitting(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/report-issue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible d'enregistrer le signalement.");
      setOrders((prev) => prev.map((o) => o.id === orderId ? {
        ...o,
        dispute_open: true,
        subOrders: o.subOrders.map((sub) => sub.shopId === shopId ? { ...sub, disputeOpen: true } : sub),
      } : o));
      setReportingKey(null);
      setReportReason("");
      setError("");
    } catch (err) {
      setError(err.message || "Impossible d'envoyer le signalement.");
    } finally {
      setReportSubmitting(false);
    }
  }

  async function handleRequestReturn(orderId, shopId) {
    const reason = returnReason.trim();
    if (reason.length < 10) { setError("Précisez votre demande en au moins 10 caractères."); return; }
    setError(""); setReturnSubmitting(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/return-request`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId, requestType: returnRequestType, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible d'envoyer la demande de retour.");
      setOrders((prev) => prev.map((o) => o.id === orderId ? {
        ...o, subOrders: o.subOrders.map((sub) => sub.shopId === shopId
          ? { ...sub, returnRequestStatus: "submitted", returnRequestedAt: data.createdAt } : sub),
      } : o));
      setReturningKey(null); setReturnReason(""); setReturnRequestType("withdrawal");
    } catch (err) { setError(err.message || "Impossible d'envoyer la demande. Réessayez."); }
    finally { setReturnSubmitting(false); }
  }

  const hasStatus = (o, s) => o.subOrders.some((sub) => sub.deliveryStatus === s);
  const filteredOrders =
    orderFilter === "all" ? orders : orders.filter((o) => hasStatus(o, orderFilter));
  const countBy = (s) => orders.filter((o) => hasStatus(o, s)).length;

  return (
    <div className="shell">
      <SiteHeader initialUser={initialUser} categories={categories} />
      <div className="orders-wrap">

        {paidId && orders.some((o) => String(o.id) === String(paidId) && o.payment_status === "paid" && o.has_successful_payment === true && o.status !== "cancelled") && (
          <div className="order-confirm-banner" style={{ background: "#e8f5e9", borderColor: "#2e7d32" }}>
            <div className="order-confirm-icon" style={{ color: "#2e7d32", display: "inline-flex" }}><CheckCircleIcon size={32} /></div>
            <h2>Paiement confirmé !</h2>
            <p>
              Le prestataire a confirmé le paiement de la commande #{paidId}. Elle peut maintenant être transmise au vendeur pour préparation.
            </p>
            <div className="order-steps">
              <div className="order-step is-active">
                <span className="order-step-dot"><PackageIcon size={18} /></span>
                Commande transmise au vendeur
              </div>
              <div className="order-step-line" />
              <div className="order-step">
                <span className="order-step-dot"><TruckIcon size={18} /></span>
                Expédiée
              </div>
              <div className="order-step-line" />
              <div className="order-step">
                <span className="order-step-dot"><CheckCircleIcon size={18} /></span>
                Livrée
              </div>
            </div>
          </div>
        )}

        {paidId && orders.some((o) => String(o.id) === String(paidId) && o.payment_status === "paid" && o.has_successful_payment === true && o.status === "cancelled") && (
          <div className="order-confirm-banner" style={{ background: "#fff7ed", borderColor: "#fdba74" }}>
            <div className="order-confirm-icon" style={{ color: "#c2410c", display: "inline-flex" }}><CreditCardIcon size={32} /></div>
            <h2>Paiement reçu — vérification nécessaire</h2>
            <p>
              Le prestataire a confirmé un paiement pour la commande #{paidId}, mais la commande est annulée. L'équipe KIMOXA doit vérifier la situation. Aucun nouveau paiement ne doit être effectué.
            </p>
          </div>
        )}

        {paidId && !orders.some((o) => String(o.id) === String(paidId) && o.payment_status === "paid" && o.has_successful_payment === true) && (
          <div className="order-confirm-banner" style={{ background: "#fff7ed", borderColor: "#fdba74" }}>
            <div className="order-confirm-icon" style={{ color: "#c2410c", display: "inline-flex" }}><CreditCardIcon size={32} /></div>
            <h2>
              {returnedOrder?.status === "cancelled"
                ? "Commande annulée — paiement non confirmé"
                : returnedOrder?.has_initiated_payment
                  ? "Paiement en cours de vérification"
                  : "Paiement non confirmé"}
            </h2>
            <p>
              {returnedOrder?.status === "cancelled"
                ? "La fenêtre de paiement a expiré et la commande a été annulée. Aucun paiement confirmé n'est enregistré."
                : returnedOrder?.has_initiated_payment
                  ? "Une tentative est toujours en cours chez le prestataire. Ne relancez pas le paiement : attendez le statut final."
                  : "Le retour de la page de paiement ne prouve pas l'encaissement. Le paiement n'a pas été confirmé ; vous pouvez réessayer depuis la commande tant que la session est encore valide."}
            </p>
          </div>
        )}

        {confirmedId && (
          <div className="order-confirm-banner">
            <div className="order-confirm-icon" style={{ color: "var(--gold-600)", display: "inline-flex" }}><CheckCircleIcon size={32} /></div>
            <h2>Commande #{confirmedId} créée — paiement requis</h2>
            <p>
              Le paiement Mobile Money est obligatoire. La commande ne sera transmise au vendeur et ne pourra être préparée qu'après confirmation du prestataire. Cliquez sur « Payer maintenant » ci-dessous.
            </p>
            <div className="order-steps">
              <div className="order-step is-active">
                <span className="order-step-dot"><PackageIcon size={18} /></span>
                Paiement requis
              </div>
              <div className="order-step-line" />
              <div className="order-step">
                <span className="order-step-dot"><TruckIcon size={18} /></span>
                Expédiée
              </div>
              <div className="order-step-line" />
              <div className="order-step">
                <span className="order-step-dot"><CheckCircleIcon size={18} /></span>
                Livrée
              </div>
            </div>
          </div>
        )}

        <div className="orders-header">
          <h1>Mes commandes</h1>
          <span className="orders-count">{initialOrdersError ? "—" : orders.length}</span>
        </div>

        {initialOrdersError && <div className="error-box" role="alert">{initialOrdersError}</div>}
        {error && <div className="error-box" role="alert">{error}</div>}

        {!initialOrdersError && (orders.length === 0 ? (
          <EmptyState
              Icon={PackageIcon}
              title="Aucune commande pour l'instant"
              hint="Parcourez le catalogue et passez votre première commande en quelques clics."
              ctaHref="/shop"
              ctaLabel="Découvrir les produits"
            />
        ) : (
          <>
            <div style={{ overflowX: "auto", maxWidth: "100%", WebkitOverflowScrolling: "touch" }}>
              <div className="vendor-filters" style={{ flexWrap: "nowrap", width: "max-content", maxWidth: "none" }}>
                <button className={`vendor-filter-btn ${orderFilter === "all" ? "active" : ""}`} onClick={() => setOrderFilter("all")}>
                  Toutes ({orders.length})
                </button>
                <button className={`vendor-filter-btn ${orderFilter === "preparation" ? "active" : ""}`} onClick={() => setOrderFilter("preparation")}>
                  Paiement requis ({countBy("preparation")})
                </button>
                <button className={`vendor-filter-btn ${orderFilter === "shipped" ? "active" : ""}`} onClick={() => setOrderFilter("shipped")}>
                  Expédiées ({countBy("shipped")})
                </button>
                <button className={`vendor-filter-btn ${orderFilter === "delivered" ? "active" : ""}`} onClick={() => setOrderFilter("delivered")}>
                  Livrées ({countBy("delivered")})
                </button>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <EmptyState
                  Icon={SearchIcon}
                  title="Aucune commande trouvée"
                  hint="Essayez de changer le filtre pour voir d'autres commandes."
                />
            ) : (
              filteredOrders.map((order) => (
                <div className="order-card" key={order.id}>
                  <div className="order-head">
                    <div>
                      <strong className="order-number">Commande #{order.id}</strong>
                      <span className="order-date">
                        {new Date(order.created_at).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" })}
                      </span>
                    </div>
                    <span className="order-total">
                      {Number(order.total).toLocaleString("fr-FR")} FCFA
                    </span>
                  </div>

                  <div className="order-meta" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, fontSize: "0.85rem" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <MapPinIcon size={14} /> {order.shipping_address}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {order.payment_method === "mobile_money" ? <><SmartphoneIcon size={14} /> Mobile Money</> : <><CreditCardIcon size={14} /> Espèces — ancienne commande</>}
                    </span>
                  </div>

                  {order.payment_method === "mobile_money" && order.status === "pending" && order.payment_status !== "paid" && order.has_initiated_payment && (
                    <div className="payment-status-note" style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "#fff7ed", color: "#9a3412", fontSize: "0.82rem" }}>
                      Une tentative Mobile Money est en cours de vérification. Ne relancez pas le paiement tant que le prestataire n'a pas communiqué son statut final.
                    </div>
                  )}

                  {order.payment_method === "mobile_money" && order.status === "pending" && order.payment_status !== "paid" && !order.has_initiated_payment && order.payment_window_expired === true && (
                    <div className="payment-status-note" style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "#fff7ed", color: "#9a3412", fontSize: "0.82rem" }}>
                      La session de paiement a expiré. Cette commande ne peut plus être payée ; créez une nouvelle commande.
                    </div>
                  )}

                  {order.payment_method === "mobile_money" && order.status === "pending" && order.payment_status !== "paid" && !order.has_initiated_payment && order.payment_window_expired !== true && (
                    <div className="order-actions" style={{ marginTop: 10 }}>
                      <button
                        className="btn btn-primary"
                        onClick={() => handlePay(order.id)}
                        disabled={payingKey === order.id}
                        style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
                      >
                        <CreditCardIcon size={16} />
                        {payingKey === order.id
                          ? "Redirection en cours..."
                          : `Payer maintenant (${Number(order.total).toLocaleString("fr-FR")} FCFA)`}
                      </button>
                    </div>
                  )}

                  {order.subOrders.map((sub) => {
                    const key = `${order.id}-${sub.shopId}`;
                    return (
                      <div className="order-sub" key={sub.shopId}>
                        <div className="order-sub-head">
                          <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <StoreIcon size={18} />
                            <span>{sub.shopName || "Boutique partenaire"}</span>
                            <span style={{ color: "var(--gold-600)", display: "inline-flex" }}><BadgeCheckIcon size={16} /></span>
                          </strong>
                          <span className={`status-pill status-${sub.deliveryStatus}`} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <StatusIcon status={sub.deliveryStatus} size={12} />
                            {STATUS_LABELS[sub.deliveryStatus] || sub.deliveryStatus}
                          </span>
                        </div>

                        <div className="order-items">
                          {sub.items.map((item, idx) => (
                            <div className="order-item-row" key={idx}>
                              <span className="order-item-name">
                                {item.quantity} × {item.productName}
                              </span>
                              <span className="order-item-qty">
                                {Number(item.priceAtPurchase * item.quantity).toLocaleString("fr-FR")} FCFA
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="order-actions" style={{ marginTop: 12 }}>
                          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                            <Link
                              href={`/orders/${order.id}/invoice`}
                              className="btn btn-primary"
                              style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                            >
                               Facture
                            </Link>
                            {sub.deliveryStatus === "shipped" && (
                              <button
                                className="btn btn-success"
                                onClick={() => handleConfirmReceipt(order.id, sub.shopId)}
                                disabled={confirmingKey === key}
                                style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                              >
                                <CheckCircleIcon size={16} /> {confirmingKey === key ? "..." : "J'ai reçu"}
                              </button>
                            )}
                          </div>
                          {["shipped", "delivered"].includes(sub.deliveryStatus) && (
                            <div style={{ marginBottom: 10, padding: 10, borderRadius: 8, background: "var(--cream-50, #faf7f2)", fontSize: "0.82rem" }}>
                              {sub.autoReleaseAt && <p style={{ margin: "0 0 6px" }}>Fin du délai de 72 heures : <strong>{new Date(sub.autoReleaseAt).toLocaleString("fr-FR")}</strong>.</p>}
                              {sub.disputeOpen ? (
                                <p style={{ margin: 0 }}>{sub.payoutStatus === "released" || sub.payoutStatus === "paid" ? "Le signalement a été transmis à l'administration. Le reversement avait déjà été libéré ; vos droits légaux restent applicables." : "Un signalement est en cours d'examen. Le reversement de cette boutique reste bloqué."}</p>
                              ) : (
                                <>
                                  <p style={{ margin: "0 0 8px" }}>Vous pouvez signaler un problème. Le délai de 72 heures ne supprime pas vos droits légaux de réclamation et de garantie.</p>
                                  {reportingKey === key ? (
                                    <form onSubmit={(e) => { e.preventDefault(); handleReportIssue(order.id, sub.shopId); }}>
                                      <textarea
                                        required
                                        minLength={10}
                                        maxLength={1500}
                                        rows={3}
                                        value={reportReason}
                                        onChange={(e) => setReportReason(e.target.value)}
                                        placeholder="Décrivez le problème rencontré…"
                                        style={{ width: "100%", marginBottom: 8 }}
                                      />
                                      <div style={{ display: "flex", gap: 8 }}>
                                        <button className="btn btn-primary" type="submit" disabled={reportSubmitting}>{reportSubmitting ? "Envoi…" : "Envoyer le signalement"}</button>
                                        <button className="btn btn-ghost" type="button" onClick={() => { setReportingKey(null); setReportReason(""); }}>Annuler</button>
                                      </div>
                                    </form>
                                  ) : (
                                    <button className="btn btn-ghost" type="button" onClick={() => { setReportingKey(key); setReportReason(""); }}>Signaler un problème</button>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                          {sub.handoverNotifiedAt && (
                            <div style={{ marginBottom: 10, padding: 10, borderRadius: 8, border: "1px solid var(--border, #e5e7eb)", fontSize: "0.82rem" }}>
                              <p style={{ margin: "0 0 8px" }}>Notification de remise envoyée le <strong>{new Date(sub.handoverNotifiedAt).toLocaleString("fr-FR")}</strong>. Kimoxa utilise cette notification comme repère pour le délai opérationnel de 7 jours ouvrables. Si la remise effective a eu lieu plus tard ou si vous n'avez pas reçu le colis, précisez-le : vos droits légaux restent applicables.</p>
                              {sub.returnRequestStatus ? (
                                <p style={{ margin: 0 }}><strong>Demande enregistrée :</strong> {sub.returnRequestStatus === "under_review" ? "en cours d'examen" : sub.returnRequestStatus === "accepted" ? "acceptée, suivi administratif en cours" : "transmise à l'administration"}.</p>
                              ) : returningKey === key ? (
                                <form onSubmit={(e) => { e.preventDefault(); handleRequestReturn(order.id, sub.shopId); }}>
                                  <label style={{ display: "block", marginBottom: 6, fontWeight: 600 }}>Type de demande</label>
                                  <select value={returnRequestType} onChange={(e) => setReturnRequestType(e.target.value)} style={{ width: "100%", marginBottom: 8 }}>
                                    <option value="withdrawal">Rétractation (changement d'avis)</option>
                                    <option value="defect">Produit défectueux</option>
                                    <option value="non_conformity">Produit non conforme à la commande</option>
                                    <option value="other">Autre motif de retour</option>
                                  </select>
                                  <textarea required minLength={10} maxLength={1500} rows={3} value={returnReason} onChange={(e) => setReturnReason(e.target.value)} placeholder="Expliquez votre demande…" style={{ width: "100%", marginBottom: 8 }} />
                                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                    <button className="btn btn-primary" type="submit" disabled={returnSubmitting}>{returnSubmitting ? "Envoi…" : "Envoyer la demande"}</button>
                                    <button className="btn btn-ghost" type="button" disabled={returnSubmitting} onClick={() => { setReturningKey(null); setReturnReason(""); }}>Annuler</button>
                                  </div>
                                </form>
                              ) : <button className="btn btn-ghost" type="button" onClick={() => { setReturningKey(key); setReturnReason(""); }}>Demander une rétractation ou un retour</button>}
                            </div>
                          )}
                          <div style={{ display: "flex", gap: 12, fontSize: "0.85rem" }}>
                            <button
                              onClick={() => handleContact(order.id, sub.shopId)}
                              disabled={contactingKey === key}
                              style={{
                                background: "none", border: "none", padding: 0,
                                color: "var(--gold-700)", cursor: "pointer",
                                display: "inline-flex", alignItems: "center", gap: 4,
                                textDecoration: "underline",
                              }}
                            >
                              <MessageIcon size={14} /> {contactingKey === key ? "Ouverture..." : "Contacter le vendeur"}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </>
        ))}
      </div>
      <BottomNav user={initialUser} />
    </div>
  );
}

export default function OrdersClient(props) {
  return (
    <Suspense fallback={<div className="shell"><div className="orders-wrap"><p>Chargement...</p></div></div>}>
      <OrdersContent {...props} />
    </Suspense>
  );
}
