import sql from "@/lib/db";

/**
 * Libère les stocks des commandes dont la fenêtre de paiement est expirée.
 *
 * Une tentative Mobile Money encore "initiated" est volontairement exclue :
 * elle peut correspondre à un paiement réellement encaissé dont le webhook
 * n'est pas encore arrivé. On ne libère jamais ce stock sans statut final.
 *
 * Les commandes historiques sans expires_at conservent le délai de secours
 * de 24 h. Les nouvelles commandes ont une fenêtre de paiement de 15 minutes.
 */
export async function cancelExpiredOrders() {
  try {
    const expiredOrders = await sql`
      SELECT id, buyer_id
      FROM orders o
      WHERE o.status = 'pending'
        AND o.payment_status <> 'paid'
        AND (
          (o.expires_at IS NOT NULL AND o.expires_at <= NOW())
          OR (o.expires_at IS NULL AND o.created_at <= NOW() - INTERVAL '24 hours')
        )
        AND NOT EXISTS (
          SELECT 1
          FROM payments p
          WHERE p.order_id = o.id
            AND p.status IN ('initiated', 'success')
        )
        AND NOT EXISTS (
          SELECT 1 FROM shop_commission_ledger l
          WHERE l.order_id = o.id AND l.payout_status = 'paid'
        )
      ORDER BY o.id
      LIMIT 50
    `;

    if (expiredOrders.length === 0) return 0;

    let cancelledCount = 0;

    for (const order of expiredOrders) {
      await sql.begin(async (tx) => {
        const [locked] = await tx`
          UPDATE orders o
          SET status = 'cancelled'
          WHERE o.id = ${order.id}
            AND o.status = 'pending'
            AND o.payment_status <> 'paid'
            AND (
              (o.expires_at IS NOT NULL AND o.expires_at <= NOW())
              OR (o.expires_at IS NULL AND o.created_at <= NOW() - INTERVAL '24 hours')
            )
            AND NOT EXISTS (
              SELECT 1 FROM payments p
              WHERE p.order_id = o.id
                AND p.status IN ('initiated', 'success')
            )
            AND NOT EXISTS (
              SELECT 1 FROM shop_commission_ledger l
              WHERE l.order_id = o.id AND l.payout_status = 'paid'
            )
          RETURNING id
        `;
        if (!locked) return;

        const items = await tx`
          SELECT oi.product_id, oi.quantity
          FROM order_items oi
          WHERE oi.order_id = ${order.id}
        `;

        for (const item of items) {
          await tx`
            UPDATE products
            SET stock_quantity = stock_quantity + ${item.quantity},
                updated_at = NOW()
            WHERE id = ${item.product_id}
          `;
          await tx`
            INSERT INTO stock_movements (product_id, type, quantity, reason)
            VALUES (
              ${item.product_id},
              'adjustment',
              ${item.quantity},
              ${"Restauration stock — paiement expiré, commande #" + order.id}
            )
          `;
        }

        await tx`
          UPDATE shop_commission_ledger
          SET status = 'voided',
              commission_amount = 0,
              payout_amount = 0,
              delivery_status = 'cancelled'
          WHERE order_id = ${order.id}
            AND payout_status <> 'paid'
        `;

        await tx`
          DELETE FROM courier_payouts
          WHERE order_id = ${order.id}
            AND status = 'due'
        `;

        await tx`
          INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address)
          VALUES (${order.buyer_id}, 'order_payment_expired', 'order', ${order.id}, 'system')
        `.catch(() => {});

        cancelledCount++;
      });
    }

    return cancelledCount;
  } catch (err) {
    console.error("[cancelExpiredOrders]", err);
    return 0;
  }
}
