export const runtime = "nodejs";

import { sameOrigin } from "@/lib/csrf";
import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { requireBuyer } from "@/lib/authHelpers";
import { sendOrderDeliveredEmail } from "@/lib/email/orders";

// POST /api/orders/[id]/confirm-receipt
// L'acheteur confirme la réception. Pour Mobile Money, le solde reste held
// jusqu'à l'échéance auto_release_at (72 h après la notification de remise).
// Aucun transfert Mobile Money automatique n'est déclenché ici.
export async function POST(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  let user;
  try {
    user = await requireBuyer();
  } catch (e) {
    return Response.json({ error: e.message }, { status: e.status || 401 });
  }

  if (!(await rateLimit(`confirm-receipt:${user.id}`, { limit: 10, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop de tentatives. Réessayez dans une minute." }, { status: 429 });
  }

  const { id: orderId } = await params;

  try {
    const body = await request.json().catch(() => ({}));
    const shopId = Number(body.shopId);

    if (!Number.isInteger(shopId) || shopId <= 0) {
      return Response.json({ error: "shopId invalide." }, { status: 400 });
    }

    const result = await sql.begin(async (tx) => {
      const [order] = await tx`
        SELECT id, buyer_id, status, payment_method, payment_status, dispute_open
        FROM orders WHERE id = ${orderId}
        FOR UPDATE
      `;

      if (!order) return { error: "Commande introuvable.", status: 404 };
      if (String(order.buyer_id) !== String(user.id) && user.role !== "admin") {
        return { error: "Accès refusé.", status: 403 };
      }
      if (order.status === "cancelled") return { error: "Commande annulée.", status: 400 };
      if (order.dispute_open) return { error: "Cette commande est en litige. La confirmation et la libération des fonds sont suspendues.", status: 409 };

      const [shopInOrder] = await tx`
        SELECT 1 FROM order_items oi
        JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id = ${orderId} AND p.shop_id = ${shopId}
        LIMIT 1
      `;
      if (!shopInOrder) {
        return { error: "Cette boutique n'appartient pas à cette commande.", status: 403 };
      }

      // Une vente Mobile Money n'est libérable qu'après confirmation
      // du fournisseur de paiement, jamais sur la seule déclaration du client.
      const [successfulPayment] = await tx`
        SELECT id FROM payments
        WHERE order_id = ${orderId} AND status = 'success'
        LIMIT 1
      `;
      const paymentConfirmed =
        order.payment_method === "mobile_money"
        && order.payment_status === "paid"
        && Boolean(successfulPayment);

      if (order.payment_method === "mobile_money" && !paymentConfirmed) {
        return { error: "Le paiement de cette commande n'est pas encore confirmé.", status: 409 };
      }

      const [ledgerBeforeConfirmation] = await tx`
        SELECT auto_release_at, payout_status, delivery_status
        FROM shop_commission_ledger
        WHERE order_id = ${orderId} AND shop_id = ${shopId}
        FOR UPDATE
      `;
      if (!ledgerBeforeConfirmation) return { error: "Sous-commande introuvable.", status: 404 };
      if (order.payment_method === "mobile_money" && !ledgerBeforeConfirmation.auto_release_at) {
        return { error: "L'échéance de remise n'est pas enregistrée. Contactez le support avant de confirmer.", status: 409 };
      }

      const [updated] = await tx`
        UPDATE shop_commission_ledger
        SET delivery_status = 'delivered',
            payout_status = ${order.payment_method === "mobile_money" ? "held" : "cod_pending"},
            payout_released_at = NULL
        WHERE order_id = ${orderId}
          AND shop_id = ${shopId}
          AND delivery_status = 'shipped'
          AND payout_status = 'held'
        RETURNING id, delivery_status, payout_status, auto_release_at
      `;

      // Idempotence : une confirmation deja enregistrée reussit en silence.
      if (!updated) {
        const [ledger] = await tx`
          SELECT delivery_status, payout_status, auto_release_at FROM shop_commission_ledger
          WHERE order_id = ${orderId} AND shop_id = ${shopId}
        `;
        if (!ledger) return { error: "Sous-commande introuvable.", status: 404 };
        if (ledger.delivery_status === "delivered") {
          return { ok: true, alreadyProcessed: true, ledger, autoReleaseAt: ledger.auto_release_at, payoutReleased: ledger.payout_status === "released" };
        }
        if (ledger.delivery_status === "preparation") {
          return { error: "Le vendeur n'a pas encore expédié la commande.", status: 400 };
        }
        return { error: `État actuel : ${ledger.delivery_status}/${ledger.payout_status}. Confirmation impossible.`, status: 409 };
      }

      const subs = await tx`
        SELECT delivery_status FROM shop_commission_ledger WHERE order_id = ${orderId}
      `;
      const allDelivered = subs.every((s) => s.delivery_status === "delivered");
      if (allDelivered) {
        await tx`UPDATE orders SET status = 'delivered' WHERE id = ${orderId}`;
      }

      await tx`
        INSERT INTO order_status_history
          (order_id, shop_id, from_status, to_status, actor_id, actor_role, reason)
        VALUES (${orderId}, ${shopId}, 'shipped', 'delivered', ${user.id}, ${user.role}, 'client_confirm_receipt')
      `;

      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address)
        VALUES (${user.id}, 'confirm_receipt', 'order', ${orderId},
                ${request.headers.get("x-forwarded-for") || "unknown"})
      `.catch(() => {});

      return { ok: true, ledger: updated, payoutReleased: false, autoReleaseAt: updated.auto_release_at, buyerId: order.buyer_id };
    });

    if (result.error) {
      return Response.json({ error: result.error }, { status: result.status });
    }

    // ----- Après commit : effets secondaires, jamais dans la transaction -----

    // 1) E-mail de livraison (non bloquant).
    try {
      const [buyer] = await sql`
        SELECT u.email, u.full_name FROM users u WHERE u.id = ${result.buyerId} LIMIT 1
      `;
      const [shopRow] = await sql`SELECT name FROM shops WHERE id = ${shopId} LIMIT 1`;
      if (buyer) {
        sendOrderDeliveredEmail({
          to: buyer.email,
          firstName: (buyer.full_name || "").split(" ")[0] || "Client",
          orderId: Number(orderId),
          shopName: shopRow?.name || "Boutique",
          autoConfirmed: false,
        }).catch(() => {});
      }
    } catch (err) {
      console.error("[confirm-receipt] e-mail :", err.message);
    }

    // 3) Notification vendeur.
    try {
      const [vendorUser] = await sql`
        SELECT u.id FROM users u JOIN shops s ON s.vendor_id = u.id WHERE s.id = ${shopId} LIMIT 1
      `;
      if (vendorUser) {
        await createNotification({
          userId: vendorUser.id,
          type: "order_delivered",
          title: `Livraison confirmée #${orderId}`,
          body: "Le client a confirmé la réception. Le solde reste bloqué jusqu'à la fin des 72 heures suivant la notification de remise, sous réserve d'absence de litige.",
          link: "/vendor/orders",
          data: { orderId: Number(orderId), shopId: Number(shopId) },
        });
      }
    } catch (err) {
      console.error("[confirm-receipt] notification :", err.message);
    }

    return Response.json({
      ok: true,
      alreadyProcessed: !!result.alreadyProcessed,
      payoutReleased: !!result.payoutReleased,
      autoReleaseAt: result.autoReleaseAt || result.ledger?.auto_release_at || null,
    });
  } catch (err) {
    console.error("[confirm-receipt] Erreur :", err);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}