"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import VendorBottomNav from "@/app/components/VendorBottomNav";
import VendorComplianceProfile from "@/app/components/VendorComplianceProfile";
import {
  ClockIcon, CheckCircleIcon, XCircleIcon, ShieldXIcon, BadgeCheckIcon,
  TruckIcon, StoreIcon, SmartphoneIcon, MapPinIcon, ShoppingCartIcon,
  LightbulbIcon,
} from "@/app/components/Icons";

const DOC_LABELS = { cni: "CNI", passeport: "Passeport", permis: "Permis de conduire" };

const STATUS_CONFIG = {
  pending: { label: "En attente de vérification", color: "#f59e0b", Icon: ClockIcon },
  active: { label: "Boutique vérifiée", color: "var(--millet-600, #2f7a3d)", Icon: CheckCircleIcon },
  suspended: { label: "Boutique suspendue", color: "#dc2626", Icon: ShieldXIcon },
  rejected: { label: "Demande non validée", color: "var(--bissap-600, #b91c3c)", Icon: XCircleIcon },
};

function Skeleton() {
  const pulse = {
    background: "linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%)",
    backgroundSize: "200% 100%",
    animation: "pulse 1.5s ease-in-out infinite",
    borderRadius: 8,
  };
  return (
    <>
      <style>{`@keyframes pulse { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>
      <div className="shell">
        <div className="topbar">
          <div className="brand">Kimoxa <span className="role-tag">Vendeur</span></div>
        </div>
        <div className="woven-strip" />
        <div className="vendor-account-wrap">
          <div style={{ ...pulse, height: 80, marginBottom: 20 }} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
            <div style={{ ...pulse, height: 200 }} />
            <div style={{ ...pulse, height: 200 }} />
            <div style={{ ...pulse, height: 200 }} />
            <div style={{ ...pulse, height: 200 }} />
          </div>
        </div>
      </div>
    </>
  );
}

export default function VendorAccountPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [shop, setShop] = useState(null);
  const [mmNumber, setMmNumber] = useState("");
  const [mmOperator, setMmOperator] = useState("orange_money");
  const [mmSaved, setMmSaved] = useState(false);
  const [mmError, setMmError] = useState("");
  const [cityInput, setCityInput] = useState("");
  const [citySaved, setCitySaved] = useState(false);
  const [cityError, setCityError] = useState("");
  const [changeRequests, setChangeRequests] = useState([]);
  const [cityChangeOpen, setCityChangeOpen] = useState(false);
  const [cityRequestValue, setCityRequestValue] = useState("");
  const [cityRequestReason, setCityRequestReason] = useState("");
  const [mobileChangeOpen, setMobileChangeOpen] = useState(false);
  const [mobileRequestNumber, setMobileRequestNumber] = useState("");
  const [mobileRequestOperator, setMobileRequestOperator] = useState("orange_money");
  const [mobileRequestReason, setMobileRequestReason] = useState("");
  const [changeRequestError, setChangeRequestError] = useState("");
  const [changeRequestBusy, setChangeRequestBusy] = useState(false);

  const [deliveryFee, setDeliveryFee] = useState(1500);
  const [offersDelivery, setOffersDelivery] = useState(true);
  const [offersPickup, setOffersPickup] = useState(true);
  const [deliverySaved, setDeliverySaved] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");

  const [newOrdersCount, setNewOrdersCount] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (!data.user || (data.user.role !== "vendor" && data.user.role !== "admin")) {
          router.push("/login");
          return;
        }
        setUser(data.user);

        fetch("/api/vendor/shop")
          .then((r) => r.json())
          .then((d) => {
            if (!d.shop) { setLoading(false); return; }
            if (d.shop) {
              setShop(d.shop);
              setMmNumber(d.shop.mobile_money_number || "");
              setMmOperator(d.shop.mobile_money_operator || d.shop.mobile_money_provider || "orange_money");
              setResubmitDocType(d.shop.id_document_type || "cni");
              setResubmitDocNumber(d.shop.id_document_number || "");
              setCityInput(d.shop.city || "");
              setDeliveryFee(d.shop.delivery_fee ?? 1500);
              setOffersDelivery(d.shop.offers_delivery ?? true);
              setOffersPickup(d.shop.offers_pickup ?? true);
            }
            setLoading(false);
          }).catch(() => setLoading(false));
      });
  }, [router]);

  useEffect(() => {
    if (!shop?.id) return;
    fetch("/api/vendor/shop/change-requests")
      .then((r) => r.json())
      .then((d) => setChangeRequests(d.requests || []))
      .catch(() => setChangeRequests([]));
  }, [shop?.id]);

  useEffect(() => {
    function loadUnread() {
      fetch("/api/conversations/unread-count")
        .then((r) => r.json())
        .then((d) => setUnreadMessages(d.unread || 0));
    }
    loadUnread();
    const timer = setInterval(loadUnread, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    fetch("/api/vendor/orders").then(async (res) => {
      if (!res.ok) return;
      const data = await res.json();
      const items = data.items || [];
      const pendingOrderIds = new Set(
        items.filter((it) => it.delivery_status === "preparation").map((it) => it.order_id)
      );
      setNewOrdersCount(pendingOrderIds.size);
    });
  }, []);

  async function handleSaveMobileMoney(e) {
    e.preventDefault();
    setMmError("");
    setMmSaved(false);

    const res = await fetch("/api/vendor/shop", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mobileMoneyNumber: mmNumber, mobileMoneyOperator: mmOperator }),
    });
    const data = await res.json();

    if (!res.ok) {
      setMmError(data.error || "Erreur lors de l'enregistrement.");
      return;
    }

    setShop(data.shop);
    setMmSaved(true);
    setTimeout(() => setMmSaved(false), 2500);
  }

  async function handleSaveCity(e) {
    e.preventDefault();
    setCitySaved(false);
    setCityError("");
    const res = await fetch("/api/vendor/shop", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ city: cityInput }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCityError(data.error || "Erreur lors de l'enregistrement.");
      return;
    }
    setShop(data.shop);
    setCitySaved(true);
    setTimeout(() => setCitySaved(false), 2500);
  }

  async function submitShopChange(changeType, newValue, reason) {
    setChangeRequestError("");
    setChangeRequestBusy(true);
    try {
      const res = await fetch("/api/vendor/shop/change-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changeType, newValue, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible d'envoyer la demande.");
      const refreshed = await fetch("/api/vendor/shop/change-requests").then((r) => r.json());
      setChangeRequests(refreshed.requests || []);
      setCityChangeOpen(false);
      setMobileChangeOpen(false);
      setCityRequestValue("");
      setCityRequestReason("");
      setMobileRequestNumber("");
      setMobileRequestReason("");
      return true;
    } catch (err) {
      setChangeRequestError(err.message || "Impossible d'envoyer la demande.");
      return false;
    } finally {
      setChangeRequestBusy(false);
    }
  }

  async function handleRequestCityChange(e) {
    e.preventDefault();
    await submitShopChange("city", cityRequestValue, cityRequestReason);
  }

  async function handleRequestMobileChange(e) {
    e.preventDefault();
    await submitShopChange("mobile_money", { number: mobileRequestNumber, operator: mobileRequestOperator }, mobileRequestReason);
  }

  async function handleSaveDelivery(e) {
    e.preventDefault();
    setDeliveryError("");
    setDeliverySaved(false);

    if (!offersDelivery && !offersPickup) {
      setDeliveryError("Vous devez proposer au moins une option (livraison ou retrait).");
      return;
    }

    const res = await fetch("/api/vendor/shop", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deliveryFee: offersDelivery ? Number(deliveryFee) || 0 : 0,
        offersDelivery,
        offersPickup,
      }),
    });
    const data = await res.json();

    if (!res.ok) {
      setDeliveryError(data.error || "Erreur lors de l'enregistrement.");
      return;
    }

    setShop(data.shop);
    setDeliverySaved(true);
    setTimeout(() => setDeliverySaved(false), 2500);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const status = shop?.status || "pending";
  const statusConfig = STATUS_CONFIG[status] || STATUS_CONFIG.pending;
  const StatusIcon = statusConfig.Icon;
  const needsVerification = status === "pending" && (!shop?.id_document_type || !shop?.has_id_document);
  const isRejected = status === "rejected";

  if (loading || !shop) return <Skeleton />;

  return (
    <div className="shell">
      <div className="topbar">
        <div className="brand">
          <ShoppingCartIcon size={20} style={{ marginRight: 6, verticalAlign: "middle" }} />
          Kimoxa <span className="role-tag">Vendeur</span>
        </div>
        <div className="topbar-actions">
          <Link href="/messages" style={{ marginRight: 10, color: "var(--sand-50)", fontSize: "0.85rem" }}>
            Messages {unreadMessages > 0 ? `(${unreadMessages})` : ""}
          </Link>
          <button onClick={handleLogout}>Déconnexion</button>
        </div>
      </div>
      <div className="woven-strip" />

      <div className="vendor-account-wrap">
        <div className="vendor-status-banner" style={{ borderColor: statusConfig.color }}>
          <div className="vendor-status-icon" style={{ background: statusConfig.color, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <StatusIcon size={24} style={{ color: "#fff" }} />
          </div>
          <div className="vendor-status-text">
            <h2>{statusConfig.label}</h2>
            <p>{user ? `Bienvenue, ${user.full_name}` : "Compte vendeur"}</p>
          </div>
          {shop?.name && <div className="vendor-shop-name">{shop.name}</div>}
        </div>

        <div className="vendor-settings-grid">
          <VendorComplianceProfile initialShop={shop} />
          {(needsVerification || isRejected) && (
            <div className="vendor-setting-card">
              <div className="vendor-setting-header">
                <span className="vendor-setting-icon" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, borderRadius: 8, background: "var(--cream-100, #f5f0e8)" }}>
                  <BadgeCheckIcon size={24} style={{ color: "var(--gold-600)" }} />
                </span>
                <h3>{isRejected ? "Resoumettre votre identité" : "Vérification d'identité"}</h3>
              </div>
              {isRejected && (
                <p className="vendor-setting-desc">
                  Motif du refus : <strong>{shop?.rejection_reason || "Non précisé"}</strong>
                </p>
              )}
              {needsVerification && (
                <p className="vendor-setting-desc">
                  Renseignez votre pièce d'identité pour activer votre boutique et commencer à vendre.
                </p>
              )}
              <p className="vendor-setting-hint">Pour soumettre ou resoumettre votre pièce d’identité, utilisez le formulaire sécurisé du tableau de bord, qui demande la photo du document.</p>
              <Link href="/vendor/dashboard" className="btn btn-primary" style={{ display: "inline-flex", marginTop: 8 }}>Ouvrir le formulaire de vérification</Link>
            </div>
          )}

          {status === "pending" && shop?.id_document_type && shop?.has_id_document && (
            <div className="vendor-setting-card">
              <div className="vendor-setting-header">
                <span className="vendor-setting-icon" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, borderRadius: 8, background: "var(--cream-100, #f5f0e8)" }}>
                  <ClockIcon size={24} style={{ color: "#f59e0b" }} />
                </span>
                <h3>Vérification en cours</h3>
              </div>
              <p className="vendor-setting-desc">
                Notre équipe vérifie votre pièce : <strong>{DOC_LABELS[shop.id_document_type]} n° {shop.id_document_number}</strong>
              </p>
              <p className="vendor-setting-hint">
                Vous pourrez publier des produits dès validation.
              </p>
            </div>
          )}

          {status === "active" && (
            <div className="vendor-setting-card" style={{ gridColumn: "1 / -1" }}>
              <div className="vendor-setting-header">
                <span className="vendor-setting-icon" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, borderRadius: 8, background: "var(--cream-100, #f5f0e8)" }}>
                  <TruckIcon size={24} style={{ color: "var(--gold-600)" }} />
                </span>
                <h3>Livraison par votre boutique ou retrait gratuit</h3>
              </div>
              <p className="vendor-setting-desc">
                Vous assurez vous-même la livraison à domicile. L'acheteur peut aussi retirer gratuitement sa commande à la boutique.
              </p>

              {deliveryError && <div className="error-box">{deliveryError}</div>}
              {deliverySaved && <div className="success-box">Options enregistrées.</div>}

              <form onSubmit={handleSaveDelivery}>
                <label style={{ display: "flex", gap: 10, padding: 12, background: "var(--cream-50, #faf7f2)", borderRadius: 8, marginBottom: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={offersDelivery}
                    onChange={(e) => setOffersDelivery(e.target.checked)}
                    style={{ width: 18, height: 18, marginTop: 4, accentColor: "var(--millet-600, #2f7a3d)", flexShrink: 0 }}
                  />
                  <div style={{ flex: 1 }}>
                    <strong style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <TruckIcon size={18} style={{ color: "var(--gold-600)" }} /> Livraison à domicile
                    </strong>
                    <div style={{ fontSize: "0.85rem", color: "var(--ink-500)", marginTop: 2 }}>
                      Votre boutique remet la commande à l'adresse indiquée par l'acheteur.
                    </div>
                  </div>
                </label>

                {offersDelivery && (
                  <div style={{ marginLeft: 30, marginBottom: 12 }}>
                    <label htmlFor="delivery-fee">Prix de livraison (FCFA)</label>
                    <input
                      id="delivery-fee"
                      type="number"
                      min="0"
                      max="50000"
                      value={deliveryFee}
                      onChange={(e) => setDeliveryFee(e.target.value)}
                      style={{ maxWidth: 200 }}
                    />
                    <div style={{ fontSize: "0.78rem", color: "var(--ink-400)", marginTop: 4, display: "flex", alignItems: "flex-start", gap: 6 }}>
                      <LightbulbIcon size={14} style={{ flexShrink: 0, marginTop: 2, color: "#f59e0b" }} />
                      <span>Vous pouvez ajuster ce tarif selon la distance et les conditions de livraison. Il est affiché à l'acheteur avant la commande.</span>
                    </div>
                  </div>
                )}

                <label style={{ display: "flex", gap: 10, padding: 12, background: "var(--cream-50, #faf7f2)", borderRadius: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={offersPickup}
                    onChange={(e) => setOffersPickup(e.target.checked)}
                    style={{ width: 18, height: 18, marginTop: 4, accentColor: "var(--millet-600, #2f7a3d)", flexShrink: 0 }}
                  />
                  <div style={{ flex: 1 }}>
                    <strong style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <StoreIcon size={18} style={{ color: "var(--gold-600)" }} /> Retrait en boutique (toujours gratuit)
                    </strong>
                    <div style={{ fontSize: "0.85rem", color: "var(--ink-500)", marginTop: 2 }}>
                      L'acheteur récupère sa commande directement à votre boutique. Le retrait est toujours gratuit.
                    </div>
                  </div>
                </label>

                <button type="submit" className="btn btn-primary" style={{ marginTop: 12 }}>
                  Enregistrer mes options
                </button>
              </form>
            </div>
          )}

          <div className="vendor-setting-card">
            <div className="vendor-setting-header">
              <span className="vendor-setting-icon" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, borderRadius: 8, background: "var(--cream-100, #f5f0e8)" }}>
                <SmartphoneIcon size={24} style={{ color: "var(--gold-600)" }} />
              </span>
              <h3>Reversements Mobile Money</h3>
            </div>
            <p className="vendor-setting-desc">
              Ce numéro sert au traitement manuel de vos demandes de reversement après livraison et confirmation des ventes éligibles.
            </p>
            {mmError && <div className="error-box">{mmError}</div>}
            {mmSaved && <div className="success-box">Coordonnées enregistrées.</div>}
            {changeRequestError && <div className="error-box">{changeRequestError}</div>}
            {shop?.mobile_money_number ? (
              <>
                <div className="vendor-readonly-value">
                  <strong>{(shop.mobile_money_operator || shop.mobile_money_provider) === "moov_money" ? "Moov Money" : "Orange Money"}</strong>
                  <div style={{ fontSize: "1.1rem", marginTop: 4 }}>{shop.mobile_money_number}</div>
                  <p className="vendor-setting-desc" style={{ marginBottom: 0 }}>Ces coordonnées sont verrouillées pour protéger vos reversements. Toute correction doit être approuvée par l'administration.</p>
                </div>
                {changeRequests.filter((r) => r.change_type === "mobile_money").slice(0, 3).map((r) => (
                  <p key={r.id} className="cell-muted" style={{ fontSize: "0.8rem" }}>
                    Demande du {new Date(r.created_at).toLocaleDateString("fr-FR")} : {r.status === "pending" ? "en attente" : r.status === "approved" ? "approuvée" : "refusée"}{r.admin_note ? ` — ${r.admin_note}` : ""}
                  </p>
                ))}
                {changeRequests.some((r) => r.change_type === "mobile_money" && r.status === "pending") ? (
                  <p className="cell-muted">Une demande de modification Mobile Money est déjà en attente.</p>
                ) : (
                  <button type="button" className="btn btn-ghost" onClick={() => { setMobileChangeOpen((v) => !v); setMobileRequestNumber(""); setMobileRequestOperator(shop.mobile_money_operator || shop.mobile_money_provider || "orange_money"); }}>
                    Demander une modification
                  </button>
                )}
                {mobileChangeOpen && (
                  <form onSubmit={handleRequestMobileChange} style={{ marginTop: 12 }}>
                    <div className="vendor-form-row">
                      <div>
                        <label htmlFor="mm-request-operator">Nouvel opérateur</label>
                        <select id="mm-request-operator" value={mobileRequestOperator} onChange={(e) => setMobileRequestOperator(e.target.value)}>
                          <option value="orange_money">Orange Money</option>
                          <option value="moov_money">Moov Money</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="mm-request-number">Nouveau numéro</label>
                        <input id="mm-request-number" required value={mobileRequestNumber} onChange={(e) => setMobileRequestNumber(e.target.value)} placeholder="70 00 00 00" />
                      </div>
                    </div>
                    <label htmlFor="mm-request-reason">Motif de la demande</label>
                    <textarea id="mm-request-reason" required minLength={10} maxLength={1000} rows={3} value={mobileRequestReason} onChange={(e) => setMobileRequestReason(e.target.value)} placeholder="Expliquez pourquoi vous souhaitez modifier ces coordonnées." style={{ width: "100%" }} />
                    <button type="submit" className="btn btn-primary" disabled={changeRequestBusy}>{changeRequestBusy ? "Envoi…" : "Envoyer la demande"}</button>
                  </form>
                )}
              </>
            ) : (
              <form onSubmit={handleSaveMobileMoney}>
                <p className="vendor-setting-desc">Vous pourrez demander une modification à l'administration après l'enregistrement initial.</p>
                <div className="vendor-form-row">
                  <div>
                    <label htmlFor="mm-operator">Opérateur</label>
                    <select id="mm-operator" value={mmOperator} onChange={(e) => setMmOperator(e.target.value)}>
                      <option value="orange_money">Orange Money</option>
                      <option value="moov_money">Moov Money</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="mm-number">Numéro</label>
                    <input id="mm-number" required value={mmNumber} onChange={(e) => setMmNumber(e.target.value)} placeholder="70 00 00 00" />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">Enregistrer</button>
              </form>
            )}
          </div>

          <div className="vendor-setting-card">
            <div className="vendor-setting-header">
              <span className="vendor-setting-icon" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, borderRadius: 8, background: "var(--cream-100, #f5f0e8)" }}>
                <MapPinIcon size={24} style={{ color: "var(--gold-600)" }} />
              </span>
              <h3>Ville de la boutique</h3>
            </div>
            <p className="vendor-setting-desc">
              Aide les acheteurs à trouver votre boutique dans le filtre "Ville".
            </p>
            {citySaved && <div className="success-box">Ville enregistrée.</div>}
            {cityError && <div className="error-box">{cityError}</div>}
            {changeRequestError && <div className="error-box">{changeRequestError}</div>}
            {shop?.city ? (
              <>
                <div className="vendor-readonly-value">
                  <strong>{shop.city}</strong>
                  <p className="vendor-setting-desc" style={{ marginBottom: 0 }}>La ville enregistrée est verrouillée. Une correction doit être approuvée par l'administration.</p>
                </div>
                {changeRequests.filter((r) => r.change_type === "city").slice(0, 3).map((r) => (
                  <p key={r.id} className="cell-muted" style={{ fontSize: "0.8rem" }}>
                    Demande du {new Date(r.created_at).toLocaleDateString("fr-FR")} : {r.status === "pending" ? "en attente" : r.status === "approved" ? "approuvée" : "refusée"}{r.admin_note ? ` — ${r.admin_note}` : ""}
                  </p>
                ))}
                {changeRequests.some((r) => r.change_type === "city" && r.status === "pending") ? (
                  <p className="cell-muted">Une demande de modification de ville est déjà en attente.</p>
                ) : (
                  <button type="button" className="btn btn-ghost" onClick={() => { setCityChangeOpen((v) => !v); setCityRequestValue(shop.city); }}>
                    Demander une modification
                  </button>
                )}
                {cityChangeOpen && (
                  <form onSubmit={handleRequestCityChange} style={{ marginTop: 12 }}>
                    <label htmlFor="city-request-value">Nouvelle ville</label>
                    <input id="city-request-value" required maxLength={80} value={cityRequestValue} onChange={(e) => setCityRequestValue(e.target.value)} placeholder="Ex : Bobo-Dioulasso" />
                    <label htmlFor="city-request-reason">Motif de la demande</label>
                    <textarea id="city-request-reason" required minLength={10} maxLength={1000} rows={3} value={cityRequestReason} onChange={(e) => setCityRequestReason(e.target.value)} placeholder="Expliquez pourquoi la ville doit être corrigée." style={{ width: "100%" }} />
                    <button type="submit" className="btn btn-primary" disabled={changeRequestBusy}>{changeRequestBusy ? "Envoi…" : "Envoyer la demande"}</button>
                  </form>
                )}
              </>
            ) : (
              <form onSubmit={handleSaveCity} style={{ display: "flex", gap: 8 }}>
                <input value={cityInput} onChange={(e) => setCityInput(e.target.value)} placeholder="Ex : Ouagadougou" style={{ flex: 1 }} required maxLength={80} />
                <button type="submit" className="btn btn-primary">Enregistrer</button>
              </form>
            )}
          </div>

          {status === "suspended" && (
            <div className="vendor-setting-card vendor-alert-card">
              <div className="vendor-setting-header">
                <span className="vendor-setting-icon" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, borderRadius: 8, background: "var(--cream-100, #f5f0e8)" }}>
                  <ShieldXIcon size={24} style={{ color: "#dc2626" }} />
                </span>
                <h3>Boutique suspendue</h3>
              </div>
              <p className="vendor-setting-desc">
                Votre boutique est temporairement suspendue. Contactez le support Kimoxa pour plus d'informations.
              </p>
            </div>
          )}
        </div>
      </div>
      <VendorBottomNav newOrdersCount={newOrdersCount} unreadMessages={unreadMessages} />
    </div>
  );
}
