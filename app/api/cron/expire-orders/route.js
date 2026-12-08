import sql from "@/lib/db";
import { isValidCronAuth } from "@/lib/cronAuth";

// Filet de sécurité quotidien : libère les commandes sans paiement final après
// expiration de leur fenêtre. Les tentatives "initiated" sont exclues, car
// elles peuvent correspondre à un encaissement dont le webhook est en retard.
// Les nouvelles commandes expirent après 15 minutes ; les anciennes sans
// expires_at conservent le délai historique de 24 heures.
export async function POST(request) {
  if (!isValidCronAuth(request)) {
    if (!process.env.CRON_SECRET) console.error("[cron] CRON_SECRET non defini - refus");
    return Response.json({ error: "Non autorise." }, { status: 401 });
  }

  try {
    const expired = await sql.begin(async (tx) => {
      const orders = await tx`
        SELECT o.id, o.buyer_id
        FROM orders o
        WHERE o.status = 'pending'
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
        ORDER BY o.id
        LIMIT 50
        FOR UPDATE OF o SKIP LOCKED
      `;

      for (const order of orders) {
        const items = await tx`
          SELECT product_id, quantity
          FROM order_items
          WHERE order_id = ${order.id}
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
          UPDATE orders
          SET status = 'cancelled'
          WHERE id = ${order.id}
            AND status = 'pending'
        `;

        await tx`
          INSERT INTO order_status_history
            (order_id, from_status, to_status, actor_id, actor_role, reason)
          VALUES (
            ${order.id},
            'pending',
            'cancelled',
            0,
            'system',
            'auto_expire_unpaid_payment_window'
          )
        `;

        await tx`
          INSERT INTO security_audit_log
            (user_id, action, resource_type, resource_id, ip_address)
          VALUES
            (${order.buyer_id}, 'order_payment_expired', 'order', ${order.id}, 'system')
        `.catch(() => {});
      }

      return orders;
    });

    return Response.json({ ok: true, expiredCount: expired.length });
  } catch (err) {
    console.error("[cron/expire-orders]", err);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

export async function GET(request) {
  return POST(request);
}
