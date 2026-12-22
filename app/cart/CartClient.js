"use client";

import EmptyState from "@/app/components/EmptyState";
import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { getCart, saveCart, updateQuantity, clearCart, cartTotal } from "@/lib/cart";
import { LEGAL_DOCUMENT_VERSIONS } from "@/lib/legal/documents.mjs";
import ProductCard from "@/app/components/ProductCard";
import SiteHeader from "@/app/components/SiteHeader";
import BottomNav from "@/app/components/BottomNav";
import {
  ShoppingCartIcon, TrashIcon, StoreIcon, TruckIcon, MapPinIcon,
  SmartphoneIcon, PackageIcon, BadgeCheckIcon,
  InfoIcon, AlertTriangleIcon, MinusIcon, PlusIcon, CheckCircleIcon,
} from "@/app/components/Icons";

export default function CartClient({ initialUser, categories, suggestions = [] }) {
  const router = useRouter();

  const [cart, setCart] = useState([]);
  const [stockRefreshing, setStockRefreshing] = useState(true);
  const [liveShops, setLiveShops] = useState({});

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState("delivery");
  const paymentMethod = "mobile_money";
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cgvAccepted, setCgvAccepted] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState("");


  // Ajout depuis les suggestions : la page reflète le panier immédiatement.
  useEffect(() => {
    const sync = () => setCart(getCart());
    window.addEventListener("fasoshop-cart-updated", sync);
    return () => window.removeEventListener("fasoshop-cart-updated", sync);
  }, []);

  useEffect(() => {
    let active = true;
    const savedCart = getCart();
    setCart(savedCart);

    if (savedCart.length === 0) {
      setStockRefreshing(false);
      return () => { active = false; };
    }

    setStockRefreshing(true);
    Promise.all(savedCart.map(async (item) => {
      try {
        const response = await fetch(`/api/products/${encodeURIComponent(item.productId)}`, {
          cache: "no-store",
        });
        if (!response.ok) return { ...item, stockCheckFailed: true };

        const data = await response.json();
        const stock = Number(data?.product?.stock_quantity);
        if (!data?.product || !Number.isInteger(stock) || stock < 0) {
          return { ...item, stockCheckFailed: true };
        }

        return { ...item, stockQuantity: stock, stockCheckFailed: false };
      } catch {
        return { ...item, stockCheckFailed: true };
      }
    })).then((refreshedCart) => {
      if (!active) return;
      saveCart(refreshedCart);
      setCart(refreshedCart);
    }).finally(() => {
      if (active) setStockRefreshing(false);
    });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    const ids = [...new Set(cart.map((i) => i.shopId).filter(Boolean))];
    if (ids.length === 0) return;
    fetch(`/api/shops/delivery?ids=${ids.join(",")}`)
      .then((r) => (r.ok ? r.json() : { shops: [] }))
      .then((d) => {
        const map = {};
        for (const s of d.shops || []) map[String(s.id)] = s;
        setLiveShops(map);
      })
      .catch(() => {});
  }, [cart]);

  useEffect(() => {
    if (!initialUser) return;
    fetch("/api/addresses").then(async (res) => {
      if (!res.ok) return;
      const data = await res.json();
      const addresses = data.addresses || [];
      setSavedAddresses(addresses);
      const defaultAddress = addresses.find((a) => a.par_defaut) || addresses[0];
      if (defaultAddress) {
        setSelectedAddressId(String(defaultAddress.id));
        setShippingAddress(defaultAddress.adresse_texte);
        if (defaultAddress.phone) setPhone(defaultAddress.phone);
      }
    });
  }, [initialUser]);

  useEffect(() => {
    if (!initialUser?.id) return;
    const controller = new AbortController();
    const syncCart = async () => {
      try {
        const totalCents = cart.reduce(
          (sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 0),
          0
        );
        await fetch("/api/cart/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: cart, totalCents }),
          signal: controller.signal,
        });
      } catch (e) {
        if (e.name !== "AbortError") console.warn("[cart sync]", e.message);
      }
    };
    const timer = setTimeout(syncCart, 1000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [cart, initialUser?.id]);

  useEffect(() => {
    if (!initialUser?.id) return;
    fetch("/api/cart/sync", { method: "DELETE" }).catch(() => {});
  }, [initialUser?.id]);

  function changeQty(productId, qty) {
    const item = getCart().find((entry) => String(entry.productId) === String(productId));
    if (!item) return;
    if (item.stockCheckFailed || !Number.isInteger(item.stockQuantity)) {
      setError("Impossible de vérifier le stock de ce produit. Actualisez le panier avant de continuer.");
      return;
    }
    if (qty > item.stockQuantity) {
      setError(`Stock insuffisant pour "${item.name}" (${item.stockQuantity} disponibles).`);
      return;
    }
    setError("");
    updateQuantity(productId, qty);
    setCart(getCart());
  }

  function removeItem(productId) {
    updateQuantity(productId, 0);
    setCart(getCart());
  }

  function handleAddressSelect(value) {
    setSelectedAddressId(value);
    if (value === "custom") {
      setShippingAddress("");
      return;
    }
    const addr = savedAddresses.find((a) => String(a.id) === value);
    if (addr) {
      setShippingAddress(addr.adresse_texte);
      if (addr.phone) setPhone(addr.phone);
    }
  }

  async function useMyLocation() {
    setLocError("");
    if (!("geolocation" in navigator)) {
      setLocError("Géolocalisation non supportée par ce navigateur.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&accept-language=fr`
          );
          const data = await res.json();
          if (data && data.display_name) {
            setShippingAddress(data.display_name.split(",").slice(0, 4).join(",").trim());
          } else {
            setShippingAddress(`Position GPS : ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          }
        } catch {
          setLocError("Conversion GPS impossible. Saisissez l'adresse manuellement.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocError("Autorisez la localisation, ou saisissez l'adresse manuellement.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const subtotal = cartTotal(cart);

  const { deliveryFee, shopDeliveryDetails, canDeliver, cannotDeliverShops, canPickup, cannotPickupShops, isMultiShop } = useMemo(() => {
    if (cart.length === 0) {
      return { deliveryFee: 0, shopDeliveryDetails: [], canDeliver: true, cannotDeliverShops: [], canPickup: true, cannotPickupShops: [], isMultiShop: false };
    }

    const byShop = {};
    let unknownCounter = 0;
    for (const item of cart) {
      const key = item.shopId ? String(item.shopId) : `unknown-${unknownCounter++}`;
      if (!byShop[key]) {
        const live = liveShops[key];
        byShop[key] = {
          key,
          shopId: item.shopId,
          identityVerified: live?.identity_verified === true,
          shopName: live?.name || item.shopName || "Boutique partenaire",
          vendorDisplayName: live?.vendor_display_name || "",
          legalEntityType: live?.legal_entity_type || "",
          activityNature: live?.activity_nature || "",
          businessName: live?.business_name || "",
          businessAddress: live?.business_address || "",
          city: live?.city || "",
          rccmNumber: live?.rccm_number || "",
          ifuNumber: live?.ifu_number || "",
          professionalAuthorizationType: live?.professional_authorization_type || "",
          professionalAuthorizationNumber: live?.professional_authorization_number || "",
          offersDelivery: live ? Boolean(live.offers_delivery) : (item.offersDelivery ?? true),
          offersPickup: live ? Boolean(live.offers_pickup) : (item.offersPickup ?? true),
          deliveryFee: live ? Number(live.delivery_fee) || 0 : item.deliveryFee != null ? Number(item.deliveryFee) : 1500,
          subtotal: 0,
          items: [],
        };
      }
      byShop[key].items.push(item);
      byShop[key].subtotal += item.price * item.quantity;
    }

    const shops = Object.values(byShop);
    const cannotDeliver = shops.filter((shop) => !shop.offersDelivery).map((shop) => shop.shopName);
    const cannotPickup = shops.filter((shop) => !shop.offersPickup).map((shop) => shop.shopName);
    const totalDeliveryFee = shops.reduce((total, shop) => total + (shop.offersDelivery ? shop.deliveryFee : 0), 0);
    return {
      deliveryFee: deliveryMethod === "delivery" ? totalDeliveryFee : 0,
      shopDeliveryDetails: shops,
      canDeliver: cannotDeliver.length === 0,
      cannotDeliverShops: cannotDeliver,
      canPickup: cannotPickup.length === 0,
      cannotPickupShops: cannotPickup,
      isMultiShop: shops.length > 1,
    };
  }, [cart, deliveryMethod, liveShops]);
  const grandTotal = subtotal + deliveryFee;
  const stockIssues = cart.filter((item) =>
    item.stockCheckFailed ||
    !Number.isInteger(item.stockQuantity) ||
    item.stockQuantity < item.quantity
  );

  async function handleCheckout(e) {
    e.preventDefault();
    if (submitting) return;
    if (!cgvAccepted) {
      setError("Vous devez lire et accepter les conditions générales de vente avant de confirmer la commande.");
      return;
    }
    if (stockRefreshing) {
      setError("Vérification du stock en cours. Réessayez dans un instant.");
      return;
    }
    if (stockIssues.length > 0) {
      const item = stockIssues[0];
      setError(item.stockCheckFailed || !Number.isInteger(item.stockQuantity)
        ? `Impossible de vérifier le stock de "${item.name}". Actualisez le panier.`
        : `Stock insuffisant pour "${item.name}" : ${item.stockQuantity} disponible(s). Réduisez la quantité.`);
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const meRes = await fetch("/api/auth/me");
      if (!meRes.ok) throw new Error("Impossible de vérifier votre connexion.");
      const me = await meRes.json();
      if (!me.user) {
        router.push("/login");
        return;
      }

      if (deliveryMethod === "delivery") {
        if (!shippingAddress.trim()) {
          setError("Merci d'indiquer une adresse de livraison.");
          return;
        }
        if (!canDeliver) {
          setError(`${cannotDeliverShops.join(", ")} ne livre pas à domicile. Passez en retrait.`);
          return;
        }
      }

      if (deliveryMethod === "pickup" && !canPickup) {
        setError(`Le retrait en boutique est indisponible pour : ${cannotPickupShops.join(", ")}.`);
        return;
      }

      if (!phone.trim()) {
        setError("Merci d'indiquer un numéro de téléphone.");
        return;
      }

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          shippingAddress: deliveryMethod === "delivery" ? shippingAddress : "",
          phone,
          paymentMethod,
          deliveryMethod,
          acceptCgv: cgvAccepted,
          cgvVersion: LEGAL_DOCUMENT_VERSIONS.cgv,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur lors de la commande.");

      clearCart();
      router.push(`/orders?confirmed=${data.order.id}&method=${paymentMethod}`);
    } catch (err) {
      setError(err.message || "Impossible de valider la commande. Réessayez.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="shell">
      <SiteHeader initialUser={initialUser} categories={categories} />

      <div className="cart-wrap">
        <div className="cart-header">
          <h1>Mon panier</h1>
          <span className="cart-count" suppressHydrationWarning>
            {cart.length} article{cart.length > 1 ? "s" : ""}
          </span>
        </div>

        {error && <div className="error-box">{error}</div>}
        {stockRefreshing && cart.length > 0 && (
          <div role="status" className="info-box">Vérification du stock disponible...</div>
        )}
        {!stockRefreshing && stockIssues.length > 0 && (
          <div role="alert" className="error-box">
            Certaines quantités dépassent le stock disponible ou n'ont pas pu être vérifiées. Ajustez le panier avant de commander.
          </div>
        )}

        {cart.length === 0 ? (
          <>
          <div className="empty-state">
            <div className="glyph" style={{ display: "inline-flex", color: "var(--gold-600)" }}><ShoppingCartIcon size={48} /></div>
            <p>Votre panier est vide.</p>
            <Link href="/shop">
              <button className="btn btn-primary" style={{ marginTop: 10 }}>Voir le catalogue</button>
            </Link>
          </div>
          {suggestions.length > 0 && (
            <section className="pdp-related" aria-label="Suggestions">
              <h2>Vous aimerez aussi</h2>
              <div className="temu-shop-grid shop-compact-grid">
                {suggestions.map((p) => <ProductCard key={p.id} p={p} user={initialUser} compact />)}
              </div>
            </section>
          )}
          </>
        ) : (
          <>
            {isMultiShop && (
              <div style={{ background: "#eff6ff", border: "1px solid #93c5fd", color: "#1e40af", padding: "10px 14px", borderRadius: "10px", fontSize: "0.85rem", marginBottom: "16px", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <InfoIcon size={18} /> Votre panier contient <strong>{shopDeliveryDetails.length} boutiques</strong> — chaque boutique prépare sa commande et propose son propre mode de livraison.
              </div>
            )}

            <section aria-label="Informations sur les vendeurs" style={{ background: "var(--cream-100, #faf7f2)", border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px", marginBottom: 16 }}>
              <h2 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>Informations sur les vendeurs</h2>
              <div style={{ display: "grid", gap: 10 }}>
                {shopDeliveryDetails.map((shop) => (
                  <div key={shop.key} style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <strong>{shop.shopName}</strong>
                      <Link href={shop.shopId ? `/boutique/${shop.shopId}` : "/shop"} style={{ fontSize: "0.8rem", textDecoration: "underline" }}>
                        Voir la boutique
                      </Link>
                    </div>
                    {shop.vendorDisplayName && <div style={{ fontSize: "0.84rem", marginTop: 3 }}>Vendeur : {shop.vendorDisplayName}</div>}
                    {shop.businessName && <div style={{ fontSize: "0.84rem" }}>Nom commercial : {shop.businessName}</div>}
                    {shop.activityNature && shop.activityNature !== "to_review" && (
                      <div style={{ fontSize: "0.82rem", color: "var(--ink-600)" }}>
                        Statut d'activité déclaré : {shop.activityNature === "professional" ? "professionnelle" : "non professionnelle"}
                      </div>
                    )}
                    {shop.businessAddress && <div style={{ fontSize: "0.82rem", color: "var(--ink-600)" }}>Adresse de l'activité : {shop.businessAddress}</div>}
                    {!shop.businessAddress && shop.city && <div style={{ fontSize: "0.82rem", color: "var(--ink-600)" }}>Localisation : {shop.city}</div>}
                    {(shop.rccmNumber || shop.ifuNumber) && (
                      <div style={{ fontSize: "0.8rem", color: "var(--ink-600)", marginTop: 2 }}>
                        {shop.rccmNumber && <>RCCM : {shop.rccmNumber}</>}
                        {shop.rccmNumber && shop.ifuNumber ? " · " : ""}
                        {shop.ifuNumber && <>IFU : {shop.ifuNumber}</>}
                      </div>
                    )}
                    {shop.professionalAuthorizationType && (
                      <div style={{ fontSize: "0.8rem", color: "var(--ink-600)" }}>
                        Autorisation : {shop.professionalAuthorizationType}
                        {shop.professionalAuthorizationNumber ? ` n° ${shop.professionalAuthorizationNumber}` : ""}
                      </div>
                    )}
                    {!shop.vendorDisplayName && !shop.businessName && !shop.businessAddress &&
                      !shop.rccmNumber && !shop.ifuNumber && !shop.professionalAuthorizationType && (
                        <p style={{ fontSize: "0.8rem", color: "var(--ink-500)", margin: "4px 0 0" }}>
                          Les informations professionnelles de cette boutique sont en cours de complément. Vous pouvez consulter sa vitrine ou contacter le vendeur via Kimoxa.
                        </p>
                      )}
                  </div>
                ))}
              </div>
            </section>

            {deliveryMethod === "delivery" && !canDeliver && (
              <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", color: "#991b1b", padding: "10px 14px", borderRadius: "10px", fontSize: "0.85rem", marginBottom: "16px", display: "flex", alignItems: "center", gap: 8 }}>
                <AlertTriangleIcon size={18} /> <strong>{cannotDeliverShops.join(", ")}</strong> ne propose{cannotDeliverShops.length > 1 ? "nt" : ""} pas la livraison à domicile. {canPickup ? "Choisissez le retrait en boutique." : "Aucun mode de réception n’est possible pour toutes les boutiques."}
              </div>
            )}

            {deliveryMethod === "pickup" && !canPickup && (
              <div role="alert" style={{ background: "#fef2f2", border: "1px solid #fca5a5", color: "#991b1b", padding: "10px 14px", borderRadius: "10px", fontSize: "0.85rem", marginBottom: "16px", display: "flex", alignItems: "center", gap: 8 }}>
                <AlertTriangleIcon size={18} />
                <span>Le retrait en boutique est indisponible chez <strong>{cannotPickupShops.join(", ")}</strong>. {canDeliver ? "Choisissez la livraison à domicile." : "Aucun mode de réception n’est possible pour toutes les boutiques."}</span>
              </div>
            )}

            {deliveryMethod === "delivery" && shopDeliveryDetails.length > 0 && (
              <div style={{ background: "var(--cream-100, #faf7f2)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 14px", marginBottom: 16, fontSize: "0.85rem" }}>
                <div style={{ fontWeight: 600, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                  <TruckIcon size={16} /> Livraison (conditions propres à chaque boutique) :
                </div>
                {shopDeliveryDetails.map((s) => (
                  <div key={s.key} style={{ display: "flex", justifyContent: "space-between", marginBottom: 2, color: "var(--ink-600)" }}>
                    <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><StoreIcon size={14} /> {s.shopName}</span><small style={{ color: "var(--ink-400)" }}>Livraison assurée par le vendeur</small></span>
                    <span style={{ fontWeight: 600, color: s.deliveryFee === 0 ? "var(--millet-600)" : "var(--ink-900)" }}>
                      {s.deliveryFee === 0 ? "Gratuite" : `${s.deliveryFee.toLocaleString("fr-FR")} FCFA`}
                    </span>
                  </div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, paddingTop: 6, borderTop: "1px dashed var(--border)", fontWeight: 700 }}>
                  <span>Total livraison</span>
                  <span>{deliveryFee.toLocaleString("fr-FR")} FCFA</span>
                </div>
              </div>
            )}

            <div className="cart-items-list">
              {shopDeliveryDetails.map((shop) => (
                <div
                  key={shop.key}
                  style={{
                    marginBottom: isMultiShop ? 16 : 0,
                    background: isMultiShop ? "var(--cream-100, #faf7f2)" : "transparent",
                    border: isMultiShop ? "1px solid var(--border)" : "none",
                    borderRadius: isMultiShop ? 12 : 0,
                    padding: isMultiShop ? "12px 8px" : 0,
                  }}
                >
                  {isMultiShop && (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 8px 12px 8px", borderBottom: "1px solid var(--border)", marginBottom: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ color: "var(--gold-600)", display: "inline-flex" }}><StoreIcon size={24} /></span>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>{shop.shopName}</div>
                          {shop.identityVerified && (
                            <div style={{ fontSize: "0.75rem", color: "#2563eb", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <BadgeCheckIcon size={12} /> Identité vérifiée
                            </div>
                          )}
                        </div>
                      </div>
                      <div style={{ textAlign: "right", fontSize: "0.85rem" }}>
                        <div style={{ color: "var(--ink-400)", fontSize: "0.75rem" }}>Sous-total</div>
                        <strong>{shop.subtotal.toLocaleString("fr-FR")} FCFA</strong>
                      </div>
                    </div>
                  )}

                  {shop.items.map((item) => (
                    <div className="cart-item-card" key={item.productId}>
                      <div className="cart-item-image">
                        {item.image ? (
                          <Image src={item.image} alt={item.name} width={96} height={96} loading="lazy" unoptimized />
                        ) : (
                          <div className="cart-item-placeholder" style={{ display: "flex", alignItems: "center", justifyContent: "center", color: "#999" }}>
                            <PackageIcon size={40} />
                          </div>
                        )}
                      </div>
                      <div className="cart-item-details">
                        <Link href={`/shop/${item.productId}`} className="cart-item-name">
                          {item.name}
                        </Link>
                        {!isMultiShop && (
                          <div className="cart-item-shop" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <StoreIcon size={14} />
                            <span>{item.shopName}</span>
                            {liveShops[String(item.shopId)]?.identity_verified === true && (
                              <span style={{ color: "#2563eb", display: "inline-flex" }} title="Identité du vendeur vérifiée">
                                <BadgeCheckIcon size={14} />
                              </span>
                            )}
                          </div>
                        )}
                        <div className="cart-item-price">{item.price.toLocaleString("fr-FR")} FCFA</div>
                        <small role="status" style={{ display: "block", marginTop: 4, color: item.stockCheckFailed || item.stockQuantity < item.quantity ? "#b91c1c" : "var(--ink-500)" }}>
                          {stockRefreshing
                            ? "Actualisation du stock..."
                            : item.stockCheckFailed || !Number.isInteger(item.stockQuantity)
                              ? "Stock non vérifié. Actualisez le panier."
                              : item.stockQuantity === 0
                                ? "Rupture de stock."
                                : item.quantity > item.stockQuantity
                                  ? `Stock disponible : ${item.stockQuantity}. Réduisez la quantité à ${item.stockQuantity}.`
                                  : `${item.stockQuantity} en stock`}
                        </small>
                        <div className="cart-item-actions">
                          <div className="qty-stepper" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            {/* Audit KIMOXA - correctif UX-2 : à quantité 1, ce bouton
                                appelait updateQuantity(id, 0), c'est-à-dire une suppression
                                silencieuse de l'article. On désactive désormais le bouton
                                "-" à 1 ; la suppression volontaire reste possible via le
                                bouton "Supprimer" dédié, déjà présent plus bas. */}
                            <button
                              onClick={() => changeQty(item.productId, item.quantity - 1)}
                              style={{ padding: "4px 8px" }}
                              disabled={stockRefreshing || item.quantity <= 1}
                              aria-label={`Diminuer la quantité de ${item.name}`}
                            >
                              <MinusIcon size={14} />
                            </button>
                            <span style={{ padding: "0 8px" }} aria-live="polite">{item.quantity}</span>
                            <button
                              onClick={() => changeQty(item.productId, item.quantity + 1)}
                              style={{ padding: "4px 8px" }}
                              disabled={stockRefreshing || item.stockCheckFailed || !Number.isInteger(item.stockQuantity) || item.quantity >= item.stockQuantity}
                              aria-label={`Augmenter la quantité de ${item.name}`}
                            >
                              <PlusIcon size={14} />
                            </button>
                          </div>
                          <button
                            className="cart-item-remove"
                            onClick={() => removeItem(item.productId)}
                            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                            aria-label={`Supprimer ${item.name} du panier`}
                          >
                            <TrashIcon size={14} /> Supprimer
                          </button>
                        </div>
                      </div>
                      <div className="cart-item-subtotal">
                        {(item.price * item.quantity).toLocaleString("fr-FR")} FCFA
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div className="cart-checkout-section">
              <h2>Réception et paiement</h2>
              <form onSubmit={handleCheckout}>
                <div className="form-group">
                  <label>Mode de réception</label>
                  <div className="payment-options">
                    <label className={`payment-option ${deliveryMethod === "delivery" ? "selected" : ""}`}>
                      <input type="radio" name="deliveryMethod" value="delivery" checked={deliveryMethod === "delivery"} onChange={() => setDeliveryMethod("delivery")} />
                      <div>
                        <div className="payment-option-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <TruckIcon size={18} /> Livraison à domicile
                        </div>
                        <div className="payment-option-desc">Livraison à votre adresse selon le mode choisi par chaque boutique</div>
                      </div>
                    </label>
                    <label className={`payment-option ${deliveryMethod === "pickup" ? "selected" : ""}`} style={!canPickup ? { opacity: 0.55, cursor: "not-allowed" } : undefined}>
                      <input type="radio" name="deliveryMethod" value="pickup" checked={deliveryMethod === "pickup"} disabled={!canPickup} onChange={() => setDeliveryMethod("pickup")} />
                      <div>
                        <div className="payment-option-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <StoreIcon size={18} /> Retrait en boutique
                        </div>
                        <div className="payment-option-desc">{canPickup ? "Gratuit · vous récupérez votre commande chez le vendeur" : "Non proposé par au moins une boutique du panier"}</div>
                      </div>
                    </label>
                  </div>
                </div>

                {deliveryMethod === "delivery" && (
                  <>
                    {savedAddresses.length > 0 && (
                      <div className="form-group">
                        <label htmlFor="saved-address">Adresse enregistrée</label>
                        <select id="saved-address" value={selectedAddressId} onChange={(e) => handleAddressSelect(e.target.value)}>
                          {savedAddresses.map((a) => (
                            <option key={a.id} value={a.id}>{a.libelle}{a.par_defaut ? " (par défaut)" : ""}</option>
                          ))}
                          <option value="custom">Autre adresse...</option>
                        </select>
                      </div>
                    )}
                    <div className="form-group">
                      <label htmlFor="address">Adresse de livraison</label>
                      <input id="address" required value={shippingAddress} onChange={(e) => setShippingAddress(e.target.value)} placeholder="Ex : Secteur 15, Ouagadougou" />
                      <button type="button" className="btn btn-ghost" style={{ marginTop: 6, width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }} onClick={useMyLocation} disabled={locating}>
                        <MapPinIcon size={16} /> {locating ? "Localisation en cours..." : "Utiliser ma position GPS"}
                      </button>
                      {locError && <small style={{ color: "#dc2626", fontSize: "0.75rem" }}>{locError}</small>}
                    </div>
                  </>
                )}

                <div className="form-group">
                  <label htmlFor="phone">Numéro de téléphone</label>
                  <input id="phone" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Ex : 70 00 00 00" />
                </div>

                <div style={{ background: "#faf7f2", border: "1px dashed var(--border)", borderRadius: 10, padding: "12px 14px", marginBottom: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: 6, color: "var(--ink-700)" }}>
                    <span>Sous-total produits</span>
                    <strong>{subtotal.toLocaleString("fr-FR")} FCFA</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: 8, color: "var(--ink-700)" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {deliveryMethod === "pickup" ? <><StoreIcon size={14} /> Retrait en boutique</> : <><TruckIcon size={14} /> Livraison</>}
                    </span>
                    <strong style={{ color: deliveryFee === 0 ? "var(--millet-600)" : "var(--ink-900)" }}>
                      {deliveryFee === 0 ? "Gratuite" : `${deliveryFee.toLocaleString("fr-FR")} FCFA`}
                    </strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: "1px solid var(--border)" }}>
            <span style={{ fontWeight: 700, color: "var(--ink-900)" }}>Total à payer</span>
                    <strong style={{ fontSize: "1.1rem", color: "var(--ink-900)" }}>
                      {grandTotal.toLocaleString("fr-FR")} FCFA
                    </strong>
                  </div>
                </div>

                <div className="form-group" style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px" }}>
                  <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", fontWeight: 500 }}>
                    <input
                      type="checkbox"
                      required
                      checked={cgvAccepted}
                      onChange={(event) => setCgvAccepted(event.target.checked)}
                      style={{ marginTop: 4 }}
                    />
                    <span>
                      J'ai lu et j'accepte les <Link href="/cgv" target="_blank" className="text-link" style={{ textDecoration: "underline" }}>Conditions générales de vente</Link> en vigueur au moment de ma commande.
                      <span style={{ display: "block", marginTop: 4, color: "var(--ink-500)", fontSize: "0.8rem", fontWeight: 400 }}>
                        Consultez également les <Link href="/cgu" target="_blank" style={{ textDecoration: "underline" }}>CGU</Link> et la <Link href="/politique-confidentialite" target="_blank" style={{ textDecoration: "underline" }}>politique de confidentialité</Link>.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="form-group">
                  <label>Mode de paiement</label>
                  <div className="payment-option selected" aria-label="Paiement en ligne obligatoire">
                    <div>
                      <div className="payment-option-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <SmartphoneIcon size={18} /> Mobile Money — obligatoire
                      </div>
                      <div className="payment-option-desc">
                        Réglez votre commande en ligne avant sa confirmation et sa transmission au vendeur.
                      </div>
                    </div>
                  </div>
                </div>

                <button type="submit" className="btn btn-primary cart-checkout-btn" disabled={submitting || !cgvAccepted || stockRefreshing || stockIssues.length > 0 || (deliveryMethod === "delivery" && !canDeliver) || (deliveryMethod === "pickup" && !canPickup)}>
                  {submitting ? "Validation..." : `Valider la commande (${grandTotal.toLocaleString("fr-FR")} FCFA)`}
                </button>
              </form>
            </div>

            <div className="cart-sticky-total">
              <div className="cart-sticky-label">Total</div>
              <div className="cart-sticky-price">{grandTotal.toLocaleString("fr-FR")} FCFA</div>
              <button className="btn btn-primary" onClick={() => window.scrollTo({ top: document.querySelector(".cart-checkout-section").offsetTop, behavior: "smooth" })}>
                Commander
              </button>
            </div>
          </>
        )}
      </div>
      <BottomNav user={initialUser} />
    </div>
  );
}
