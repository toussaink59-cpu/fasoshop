import sql from "@/lib/db";
import { isValidCronAuth } from "@/lib/cronAuth";

// Cron quotidien (02:00 UTC) : expire les commandes non payées depuis plus de 24 h.
export async function POST(request) {
  // Fail-closed + comparaison timing-safe (voir lib/cronAuth.js)
  if (!isValidCronAuth(request)) {
    if (!process.env.CRON_SECRET) console.error("[cron] CRON_SECRET non defini - refus");
    return Response.json({ error: "Non autorise." }, { status: 401 });
  }

  try {
    const expired = await sql.begin(async (tx) => {
      const orders = await tx`
        SELECT id, promo_code FROM orders
        WHERE status = 'pending'
          AND payment_status <> 'paid'
          AND created_at < NOW() - INTERVAL '24 hours'
          AND NOT EXISTS (
            SELECT 1 FROM payments p
            WHERE p.order_id = orders.id AND p.status = 'success'
          )
      `;

      for (const o of orders) {
        const items = await tx`
          SELECT product_id, quantity FROM order_items WHERE order_id = ${o.id}
        `;
        for (const it of items) {
          await tx`
            UPDATE products SET stock_quantity = stock_quantity + ${it.quantity}
            WHERE id = ${it.product_id}
          `;
        }

        // La commande n'a jamais été payée : libérer les réservations
        // de frais livreur et de code promo créées au checkout.
        await tx`
          DELETE FROM courier_payouts
          WHERE order_id = ${o.id}
            AND status = 'due'
        `;

        if (o.promo_code) {
          await tx`
            UPDATE promo_codes
            SET used_count = GREATEST(used_count - 1, 0)
            WHERE code = ${o.promo_code}
          `;
        }

        await tx`
          UPDATE shop_commission_ledger
          SET status = 'voided', commission_amount = 0, payout_amount = 0, delivery_status = 'cancelled'
          WHERE order_id = ${o.id}
        `;

        await tx`UPDATE orders SET status = 'cancelled' WHERE id = ${o.id}`;

        await tx`
          INSERT INTO order_status_history (order_id, from_status, to_status, actor_id, actor_role, reason)
          VALUES (${o.id}, 'pending', 'cancelled', 0, 'system', 'auto_expire_unpaid_24h')
        `;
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
