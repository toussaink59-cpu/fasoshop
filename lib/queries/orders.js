import sql from "@/lib/db";
import { cancelExpiredOrders } from "@/lib/queries/cancelExpiredOrders";

// Historique des commandes de l'acheteur connecté, avec le détail par
// boutique (chaque boutique gère sa propre sous-commande et son propre
// statut de livraison).
export async function getBuyerOrders(userId) {
  try {
    await cancelExpiredOrders();

    const orders = await sql`
      SELECT
        id,
        status,
        total,
        shipping_address,
        phone,
        payment_method,
        payment_status,
        dispute_open,
        expires_at,
        (expires_at IS NOT NULL AND expires_at <= NOW()) AS payment_window_expired,
        created_at,
        EXISTS (
          SELECT 1
          FROM payments p
          WHERE p.order_id = orders.id AND p.status = 'success'
        ) AS has_successful_payment,
        EXISTS (
          SELECT 1
          FROM payments p
          WHERE p.order_id = orders.id AND p.status = 'initiated'
        ) AS has_initiated_payment
      FROM orders
      WHERE buyer_id = ${userId}
      ORDER BY created_at DESC
    `;

    for (const order of orders) {
      const items = await sql`
        SELECT
          oi.quantity,
          oi.price_at_purchase,
          p.name AS product_name,
          s.id AS shop_id,
          s.name AS shop_name,
          COALESCE(l.delivery_status, 'preparation') AS delivery_status,
          l.handover_notified_at,
          l.auto_release_at,
          l.payout_status,
          EXISTS (
            SELECT 1 FROM order_disputes d
            WHERE d.order_id = oi.order_id AND d.shop_id = s.id
              AND d.status IN ('open', 'under_review', 'refund_pending')
          ) AS shop_dispute_open,
          (SELECT r.status FROM order_return_requests r
            WHERE r.order_id = oi.order_id AND r.shop_id = s.id
              AND r.status IN ('submitted', 'under_review', 'accepted')
            ORDER BY r.created_at DESC LIMIT 1) AS return_request_status,
          (SELECT r.created_at FROM order_return_requests r
            WHERE r.order_id = oi.order_id AND r.shop_id = s.id
              AND r.status IN ('submitted', 'under_review', 'accepted')
            ORDER BY r.created_at DESC LIMIT 1) AS return_requested_at
        FROM order_items oi
        JOIN products p ON p.id = oi.product_id
        JOIN shops s ON s.id = p.shop_id
        LEFT JOIN shop_commission_ledger l
          ON l.order_id = oi.order_id AND l.shop_id = s.id
        WHERE oi.order_id = ${order.id}
      `;

      const shopsMap = {};
      for (const item of items) {
        if (!shopsMap[item.shop_id]) {
          shopsMap[item.shop_id] = {
            shopId: item.shop_id,
            shopName: item.shop_name,
            deliveryStatus: item.delivery_status,
            handoverNotifiedAt: item.handover_notified_at,
            autoReleaseAt: item.auto_release_at,
            payoutStatus: item.payout_status,
            disputeOpen: Boolean(item.shop_dispute_open),
            returnRequestStatus: item.return_request_status || null,
            returnRequestedAt: item.return_requested_at || null,
            items: [],
          };
        }
        shopsMap[item.shop_id].items.push({
          productName: item.product_name,
          quantity: item.quantity,
          priceAtPurchase: item.price_at_purchase,
        });
      }

      order.subOrders = Object.values(shopsMap);
    }

    return orders;
  } catch (err) {
    console.error("[orders.js:getBuyerOrders] DB error:", err.message);
    return null;
  }
}
