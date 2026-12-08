// app/api/orders/[id]/pay/route.js
import sql from "@/lib/db";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { getProvider } from "@/lib/payment/provider";
import { getExistingPaymentAttemptState, isProviderInitiationFailureRetryable } from "@/lib/payment/financial-guards.mjs";
import { cancelExpiredOrders } from "@/lib/queries/cancelExpiredOrders";

// POST /api/orders/[id]/pay
// Réserve une seule tentative active par commande avant tout appel réseau au fournisseur.
export async function POST(request, { params }) {
  const userId = request.headers.get("x-user-id");
  const { id: orderId } = await params;
  if (!userId) return Response.json({ error: "Non authentifié." }, { status: 401 });
  await cancelExpiredOrders();

  const key = `pay:${userId}:${clientKey(request)}`;
  if (!(await rateLimit(key, { limit: 3, windowMs: 60_000 }))) {
    return Response.json(
      { error: "Trop de tentatives de paiement. Réessayez dans une minute." },
      { status: 429 }
    );
  }

  try {
    const { name: providerName, adapter } = getProvider();
    const baseUrl = process.env.APP_BASE_URL || new URL(request.url).origin;

    // Le verrou sur la commande sérialise deux initiations concurrentes.
    // La ligne payments est créée avant le réseau : une réponse perdue ne permet
    // donc pas de créer aveuglément une seconde session fournisseur.
    const reservation = await sql.begin(async (tx) => {
      const [order] = await tx`
        SELECT
          o.id, o.buyer_id, o.total, o.status, o.payment_status,
          o.payment_method, o.phone, o.expires_at,
          u.full_name AS buyer_full_name,
          u.email AS buyer_email
        FROM orders o
        JOIN users u ON u.id = o.buyer_id
        WHERE o.id = ${orderId}
        FOR UPDATE OF o
      `;

      if (!order || String(order.buyer_id) !== String(userId)) {
        return { error: "Commande introuvable.", status: 404 };
      }
      if (order.payment_method !== "mobile_money") {
        return {
          error: "Cette commande n'est pas configurée pour un paiement en ligne.",
          status: 400,
        };
      }
      if (order.status !== "pending" || order.payment_status === "paid") {
        return { error: "Cette commande a déjà été traitée.", status: 409 };
      }
      if (order.expires_at && new Date(order.expires_at) < new Date()) {
        return {
          error: "Cette commande a expiré. Veuillez en créer une nouvelle.",
          status: 400,
        };
      }

      const payments = await tx`
        SELECT id, status
        FROM payments
        WHERE order_id = ${order.id}
        ORDER BY created_at DESC, id DESC
      `;
      const attemptState = getExistingPaymentAttemptState(payments);

      if (attemptState === "already_paid") {
        return { error: "Cette commande possède déjà un paiement confirmé.", status: 409 };
      }
      if (attemptState === "in_progress") {
        return {
          error: "Une tentative de paiement est déjà en cours ou doit être vérifiée. Ne relancez pas le paiement.",
          status: 409,
          paymentPendingReview: true,
        };
      }

      const transactionId = `KMX-${order.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const [payment] = await tx`
        INSERT INTO payments (order_id, provider, transaction_id, status, amount, raw_response)
        VALUES (
          ${order.id},
          ${providerName},
          ${transactionId},
          'initiated',
          ${order.total},
          ${JSON.stringify({ initiation_state: "reserved" })}::jsonb
        )
        RETURNING id, order_id, transaction_id, amount
      `;

      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address)
        VALUES (${userId}, 'payment_initiated', 'payment', ${order.id}, ${clientKey(request)})
      `.catch(() => {});

      return {
        payment,
        customerPhoneNumber: order.phone,
        customerFullName: order.buyer_full_name,
        customerEmail: order.buyer_email,
      };
    });

    if (reservation.error) {
      return Response.json(
        { error: reservation.error, paymentPendingReview: reservation.paymentPendingReview || false },
        { status: reservation.status }
      );
    }

    const payment = reservation.payment;
    const customerPhoneNumber = reservation.customerPhoneNumber;
    const customerFullName = reservation.customerFullName;
    const customerEmail = reservation.customerEmail;
    let initiation;

    try {
      initiation = await adapter.initiate({
        transactionId: payment.transaction_id,
        amount: payment.amount,
        description: `Commande Kimoxa #${payment.order_id}`,
        customerPhoneNumber,
        customerFullName,
        customerEmail,
        notifyUrl: `${baseUrl}/api/payments/${providerName}/webhook`,
        returnUrl: `${baseUrl}/orders?paid=${payment.order_id}`,
        cancelUrl: `${baseUrl}/orders?payment=cancelled&order=${payment.order_id}`,
        orderId: payment.order_id,
      });

      if (!initiation?.paymentUrl) {
        throw new Error("Le fournisseur n'a pas retourné d'URL de paiement.");
      }
    } catch (initiationError) {
      // Seul un refus certain libère la tentative. Une coupure réseau/5xx
      // peut survenir après acceptation côté fournisseur : elle reste verrouillée.
      const safeToRetry = isProviderInitiationFailureRetryable(initiationError);
      await sql`
        UPDATE payments
        SET
          status = CASE WHEN ${safeToRetry} THEN 'failed' ELSE status END,
          raw_response = ${JSON.stringify({
            initiation_state: safeToRetry ? "provider_rejected" : "provider_response_unconfirmed",
            error_name: initiationError?.name || "ProviderError",
          })}::jsonb,
          updated_at = NOW()
        WHERE id = ${payment.id} AND status = 'initiated'
      `.catch(() => {});

      console.error("[orders/pay] Initiation fournisseur non confirmée:", initiationError);
      return Response.json(
        {
          error: safeToRetry
            ? "Le fournisseur a refusé l'initialisation. Vous pouvez réessayer."
            : "La réponse du fournisseur n'a pas pu être confirmée. Ne relancez pas le paiement et contactez le support.",
          paymentPendingReview: !safeToRetry,
          retryAllowed: safeToRetry,
        },
        { status: 502 }
      );
    }

    const providerToken = initiation.providerData?.providerToken || null;
    if (providerName === "ligdicash" && !providerToken) {
      throw new Error("LigdiCash n'a pas retourné le token de confirmation requis.");
    }

    // Le token opaque est conservé dans sa colonne dédiée et exclu du JSON
    // de diagnostic pour éviter sa diffusion via les vues de réponses brutes.
    const safeProviderData = { ...(initiation.providerData || {}) };
    delete safeProviderData.providerToken;

    await sql`
      UPDATE payments
      SET provider_token = ${providerToken},
          raw_response = ${JSON.stringify(safeProviderData)}::jsonb,
          updated_at = NOW()
      WHERE id = ${payment.id} AND status = 'initiated'
    `;

    return Response.json({ paymentUrl: initiation.paymentUrl, provider: providerName });
  } catch (err) {
    console.error("[orders/pay] Erreur initiation paiement:", err);
    return Response.json(
      { error: "Impossible de préparer le paiement. Contactez le support avant de réessayer." },
      { status: 500 }
    );
  }
}
