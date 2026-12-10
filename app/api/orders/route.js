export const runtime = "nodejs";
import { sameOrigin } from "@/lib/csrf";
import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { logger, generateRequestId } from "@/lib/logger";
import { isSupportedOrderPaymentMethod } from "@/lib/payment/financial-guards.mjs";
import { cancelExpiredOrders } from "@/lib/queries/cancelExpiredOrders";

// Taux commercial officiel KIMOXA : 8 % sur les produits uniquement.
// Il est fixé côté serveur et ne dépend jamais d'une variable modifiable
// dans l'environnement ou d'une donnée fournie par le navigateur.
const COMMISSION_RATE_PERCENT = 8;
function getCommissionRate() {
  return COMMISSION_RATE_PERCENT / 100;
}

export async function POST(request) {
  const requestId = generateRequestId();
  const startTime = Date.now();

  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  // Limitation distribuée : une limite globale par IP et une limite par acheteur.
  const ipAllowed = await rateLimit(`order:create:ip:${clientKey(request)}`, { limit: 20, windowMs: 60_000 });
  const userAllowed = await rateLimit(`order:create:user:${user.id}`, { limit: 5, windowMs: 60_000 });
  if (!ipAllowed || !userAllowed) {
    return NextResponse.json({ error: "Trop de commandes. Réessayez dans une minute." }, { status: 429 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 64 * 1024) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps de requête invalide" }, { status: 400 });
  }

  const { items, shippingAddress, phone, paymentMethod, deliveryMethod, promo_code } = body;

  // === Validation des entrées ===
  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "Panier vide" }, { status: 400 });
  }

  // Limite anti-DoS sur le nombre d'items
  if (items.length > 50) {
    return NextResponse.json(
      { error: "Trop d'articles dans le panier (max 50)." },
      { status: 400 }
    );
  }

  if (deliveryMethod === "delivery" && (!shippingAddress || !shippingAddress.trim())) {
    return NextResponse.json({ error: "Adresse de livraison requise" }, { status: 400 });
  }

  if (!phone || !phone.trim()) {
    return NextResponse.json({ error: "Numéro de téléphone requis" }, { status: 400 });
  }

  // FIX : validation minimale du format téléphone (évite les injections
  // de caractères dans les SMS/e-mails et les numéros inutilisables)
  const cleanPhone = String(phone).trim();
  if (!/^[+\d][\d\s.\-()]{5,19}$/.test(cleanPhone)) {
    return NextResponse.json({ error: "Format de numéro de téléphone invalide." }, { status: 400 });
  }

  if (!isSupportedOrderPaymentMethod(paymentMethod)) {
    return NextResponse.json({
      error: "Le paiement en ligne Mobile Money est obligatoire pour toute nouvelle commande. Le paiement à la livraison n'est plus accepté.",
    }, { status: 400 });
  }

  if (!["delivery", "pickup"].includes(deliveryMethod)) {
    return NextResponse.json({ error: "Mode de livraison invalide" }, { status: 400 });
  }

  // === CAST explicite des IDs (localStorage donne des strings) ===
  const productIds = items.map((i) => Number(i.productId)).filter((n) => Number.isInteger(n) && n > 0);

  if (productIds.length !== items.length) {
    return NextResponse.json({ error: "Produits invalides dans le panier" }, { status: 400 });
  }

  // === Validation stricte des quantites (entier > 0, max 99) ===
  for (const item of items) {
    const q = item.quantity;
    if (!Number.isInteger(q) || q < 1 || q > 99) {
      return NextResponse.json(
        { error: "Quantite invalide (doit etre un entier entre 1 et 99)." },
        { status: 400 }
      );
    }
  }

  // Libérer les commandes de paiement expirées avant de vérifier le stock.
  await cancelExpiredOrders();

  // === Résolution des produits avec stock réel ===
  const products = await sql`
    SELECT p.id, p.price, p.stock_quantity, p.name, p.shop_id, p.status, p.low_stock_threshold,
           s.name AS shop_name, s.delivery_fee AS shop_delivery_fee, u.id AS vendor_id,
           u.email AS vendor_email, u.full_name AS vendor_name
    FROM products p
    JOIN shops s ON s.id = p.shop_id
    JOIN users u ON u.id = s.vendor_id
    WHERE p.id = ANY(${productIds}::int[])
  `;

  const productsMap = Object.fromEntries(products.map((p) => [p.id, p]));

  // Vérif disponibilité + stock
  for (const item of items) {
    const pid = Number(item.productId);
    const p = productsMap[pid];
    if (!p) {
      return NextResponse.json({ error: `Produit ${pid} introuvable` }, { status: 400 });
    }
    if (p.status !== "active") {
      return NextResponse.json({ error: `Produit "${p.name}" indisponible` }, { status: 400 });
    }
    if (p.stock_quantity < item.quantity) {
      return NextResponse.json(
        { error: `Stock insuffisant pour "${p.name}" (${p.stock_quantity} restants)` },
        { status: 400 }
      );
    }
  }

  // FIX FINANCE/SÉCURITÉ : un vendeur ne peut PAS acheter ses propres produits.
  // Bloque le wash trading (fausses ventes pour laver de l'argent), la
  // manipulation des stats et la fraude à la commission.
  for (const p of products) {
    if (String(p.vendor_id) === String(user.id)) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas commander vos propres produits." },
        { status: 400 }
      );
    }
  }

  // === Chargement des boutiques ===
  const shopIds = [...new Set(products.map((p) => p.shop_id))];
  const shops = await sql`
    SELECT id, name, status, delivery_fee, offers_delivery, offers_pickup, delivers_own_orders
    FROM shops
    WHERE id = ANY(${shopIds}::int[])
  `;
  const shopsMap = Object.fromEntries(shops.map((s) => [s.id, s]));

  // Vérif : toutes les boutiques doivent être actives
  for (const s of shops) {
    if (s.status !== "active") {
      return NextResponse.json(
        { error: `Boutique "${s.name}" temporairement indisponible` },
        { status: 400 }
      );
    }
  }

  // Vérif : livraison à domicile vs options boutique
  if (deliveryMethod === "delivery") {
    for (const s of shops) {
      if (!s.offers_delivery) {
        return NextResponse.json(
          { error: `"${s.name}" ne propose pas la livraison à domicile. Choisissez le retrait.` },
          { status: 400 }
        );
      }
    }
  }

  // === Calcul des frais de livraison PAR BOUTIQUE ===
  let deliveryFee = 0;
  if (deliveryMethod === "delivery") {
    for (const s of shops) {
      deliveryFee += Number(s.delivery_fee) || 0;
    }
  }

  // Exécution de la livraison par boutique : aucun frais ne doit être
  // attribué au vendeur si celui-ci ne réalise pas la livraison.
  const shopsDelivering = shops.filter((shop) => Boolean(shop.delivers_own_orders)).length;
  const shopsUsingPlatformDelivery = shops.length - shopsDelivering;
  const fulfilledBy = deliveryMethod !== "delivery"
    ? "vendor"
    : shopsDelivering > 0 && shopsUsingPlatformDelivery > 0
      ? "mixed"
      : shopsUsingPlatformDelivery > 0 ? "kimoxa" : "vendor";

  // === Total final ===
  const subtotalProducts = items.reduce(
    (sum, i) => sum + Number(productsMap[Number(i.productId)].price) * i.quantity,
    0
  );
  const grandTotal = Math.max(0, subtotalProducts + deliveryFee);

  // === PROMO CODE ===
  let promoDiscount = 0;
  let validPromoCode = null;
  let finalTotal = grandTotal;

  // Taux commercial fixe, calculé uniquement côté serveur.
  const COMMISSION_RATE = getCommissionRate();

  // === Transaction atomique : commande + stock + ledger ===
  try {
    const result = await sql.begin(async (tx) => {
      // Validation promo DANS la transaction (anti-race).
      // Si le client a validé un code, une expiration ou un quota dépassé
      // doit interrompre le checkout : ne jamais charger un total sans remise
      // après avoir affiché un total réduit.
      if (promo_code && String(promo_code).trim()) {
        const normalizedPromoCode = String(promo_code).trim().toUpperCase();
        const [promo] = await tx`
          SELECT * FROM promo_codes
          WHERE code = ${normalizedPromoCode}
            AND active = true
            AND (expires_at IS NULL OR expires_at >= NOW())
            AND (max_uses IS NULL OR used_count < max_uses)
          FOR UPDATE
        `;

        if (!promo) {
          throw Object.assign(new Error("Ce code promo n'est plus valide. Vérifiez-le puis réessayez."), { code: "promo_invalid" });
        }

        const shopSubtotal = items.reduce((sum, it) => {
          const pp = productsMap[Number(it.productId)];
          return pp && Number(pp.shop_id) === Number(promo.shop_id) ? sum + Number(pp.price) * it.quantity : sum;
        }, 0);

        if (shopSubtotal <= 0 || shopSubtotal < Number(promo.min_amount || 0)) {
          throw Object.assign(new Error("Le panier ne remplit plus les conditions de ce code promo."), { code: "promo_invalid" });
        }

        const discountValue = Number(promo.discount_value);
        if (
          !Number.isFinite(discountValue) ||
          discountValue <= 0 ||
          !["percent", "fixed"].includes(promo.discount_type) ||
          (promo.discount_type === "percent" && discountValue > 90)
        ) {
          throw Object.assign(new Error("Ce code promo est mal configuré. Contactez la boutique."), { code: "promo_invalid" });
        }

        promoDiscount = promo.discount_type === "percent"
          ? Math.min(shopSubtotal, Math.round(shopSubtotal * discountValue / 100))
          : Math.min(discountValue, shopSubtotal);
        validPromoCode = promo.code;
        finalTotal = Math.max(0, grandTotal - promoDiscount);
        await tx`UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ${promo.id}`;
      }

      // 1. Création commande
      const [newOrder] = await tx`
        INSERT INTO orders (buyer_id, shipping_address, phone, payment_method,
                            total, subtotal, delivery_fee, status, delivery_method, fulfilled_by, promo_code, promo_discount, expires_at)
        VALUES (${user.id}, ${shippingAddress || ""}, ${cleanPhone}, ${paymentMethod},
                ${finalTotal}, ${subtotalProducts}, ${deliveryFee}, 'pending', ${deliveryMethod}, ${fulfilledBy}, ${validPromoCode}, ${promoDiscount},
                NOW() + INTERVAL '15 minutes')
        RETURNING id, total, subtotal, delivery_fee, status, expires_at
      `;

      // 2. Items + déstockage
      const subtotalsByShop = {};
      for (const item of items) {
        const pid = Number(item.productId);
        const p = productsMap[pid];
        const lineTotal = Number(p.price) * item.quantity;

        await tx`
          INSERT INTO order_items (order_id, product_id, quantity, price_at_purchase)
          VALUES (${newOrder.id}, ${p.id}, ${item.quantity}, ${Number(p.price)})
        `;

        const oldStock = p.stock_quantity;
        // Verrouiller la ligne produit avant UPDATE
        const [locked] = await tx`
          SELECT id, stock_quantity FROM products WHERE id = ${p.id} FOR UPDATE
        `;
        if (!locked || locked.stock_quantity < item.quantity) {
          throw new Error(`Stock insuffisant pour "${p.name}" (concurrence)`);
        }
        const [upd] = await tx`
          UPDATE products
          SET stock_quantity = stock_quantity - ${item.quantity}
          WHERE id = ${p.id}
          RETURNING id
        `;
        if (!upd) {
          throw new Error(`Stock insuffisant pour "${p.name}" (concurrence)`);
        }
        p.stock_quantity = oldStock - item.quantity;

        if (!subtotalsByShop[p.shop_id]) subtotalsByShop[p.shop_id] = 0;
        subtotalsByShop[p.shop_id] += lineTotal;
      }

      // 3. Commission ledger par boutique
      for (const [shopId, shopSubtotal] of Object.entries(subtotalsByShop)) {
        const commissionAmount = Math.round(shopSubtotal * COMMISSION_RATE);
        const shop = shopsMap[Number(shopId)];
        const shopDeliveryFee = deliveryMethod === "delivery"
          ? Math.max(0, Math.round(Number(shop?.delivery_fee || 0)))
          : 0;
        const vendorDelivers = deliveryMethod === "delivery" && Boolean(shop?.delivers_own_orders);
        const vendorDeliveryFee = vendorDelivers ? shopDeliveryFee : 0;

        // La commission s'applique uniquement aux produits. La livraison est
        // ajoutée au vendeur uniquement lorsqu'il livre lui-même.
        const payoutAmount = shopSubtotal - commissionAmount + vendorDeliveryFee;

        await tx`
          INSERT INTO shop_commission_ledger
            (shop_id, order_id, commission_amount, gross_amount, status,
             commission_rate, payout_amount, payout_status, delivery_fee_amount)
          VALUES (${Number(shopId)}, ${newOrder.id}, ${commissionAmount}, ${shopSubtotal}, 'due',
                  ${COMMISSION_RATE * 100}, ${payoutAmount}, 'held', ${vendorDeliveryFee})
        `;

        // Si KIMOXA prend en charge la livraison, les frais sont isolés dans
        // le ledger livreur et ne gonflent jamais le solde retirable du vendeur.
        if (shopDeliveryFee > 0 && !vendorDelivers) {
          await tx`
            INSERT INTO courier_payouts (order_id, shop_id, amount, status)
            VALUES (${newOrder.id}, ${Number(shopId)}, ${shopDeliveryFee}, 'due')
          `;
        }
      }

      return newOrder;
    });

    // Aucune confirmation opérationnelle ni notification vendeur n'est envoyée
    // ici : la commande est encore en attente du paiement. Le webhook fournisseur
    // notifiera les boutiques uniquement après une confirmation signée et validée.

    logger.info("Order created", {
      route: "/api/orders",
      method: "POST",
      request_id: requestId,
      user_id: user.id,
      order_id: result.id,
      total: result.total,
      duration_ms: Date.now() - startTime,
    });
    return NextResponse.json({ order: result });
  } catch (err) {
    logger.error("Order creation failed", {
      route: "/api/orders",
      method: "POST",
      request_id: requestId,
      error: err.message,
      duration_ms: Date.now() - startTime,
    });
    if (err?.code === "promo_invalid") {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json(
      { error: "Erreur lors de la commande" },
      { status: 500 }
    );
  }
}