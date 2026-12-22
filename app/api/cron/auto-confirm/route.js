import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { isValidCronAuth } from "@/lib/cronAuth";

// Vérifie toutes les 15 minutes les remises dont la fenêtre de 72 h est échue.
// Le délai commence à created_at de la notification in-app adressée à l'acheteur.
// Cette tâche libère le solde dans le ledger ; elle n'envoie aucun Mobile Money.
export async function POST(request) {
  if (!isValidCronAuth(request)) {
    if (!process.env.CRON_SECRET) console.error("[cron] CRON_SECRET non defini - refus");
    return Response.json({ error: "Non autorise." }, { status: 401 });
  }

  try {
    const processed = await sql.begin(async (tx) => {
      const due = await tx`
        SELECT l.id AS ledger_id, l.order_id, l.shop_id, l.delivery_status,
               o.payment_method, o.buyer_id
        FROM shop_commission_ledger l
        JOIN orders o ON o.id = l.order_id
        WHERE l.auto_release_at IS NOT NULL
          AND l.auto_release_at <= NOW()
          AND l.payout_status = 'held'
          AND l.delivery_status IN ('shipped', 'delivered')
          AND o.status <> 'cancelled'
          AND COALESCE(o.dispute_open, FALSE) = FALSE
          AND NOT EXISTS (
            SELECT 1 FROM order_return_requests rr
            WHERE rr.order_id = l.order_id AND rr.shop_id = l.shop_id
              AND rr.status IN ('submitted', 'under_review', 'accepted')
          )
          AND (
            o.payment_method <> 'mobile_money'
            OR (
              o.payment_status = 'paid'
              AND EXISTS (
                SELECT 1 FROM payments p
                WHERE p.order_id = o.id AND p.status = 'success'
              )
            )
          )
        ORDER BY l.auto_release_at, l.id
        LIMIT 25
        FOR UPDATE OF l SKIP LOCKED
      `;

      const completed = [];
      for (const row of due) {
        const releaseStatus = row.payment_method === "mobile_money" ? "released" : "cod_pending";
        const [updated] = await tx`
          UPDATE shop_commission_ledger
          SET delivery_status = 'delivered',
              payout_status = ${releaseStatus},
              payout_released_at = ${releaseStatus === "released" ? new Date() : null}
          WHERE id = ${row.ledger_id}
            AND payout_status = 'held'
            AND auto_release_at <= NOW()
          RETURNING id, payout_amount
        `;
        if (!updated) continue;

        if (row.delivery_status === "shipped") {
          await tx`
            INSERT INTO order_status_history
              (order_id, shop_id, from_status, to_status, actor_id, actor_role, reason)
            VALUES (${row.order_id}, ${row.shop_id}, 'shipped', 'delivered',
                    ${row.buyer_id}, 'system_auto', 'auto_release_after_72_hours')
          `;
        }

        const subOrders = await tx`
          SELECT delivery_status FROM shop_commission_ledger WHERE order_id = ${row.order_id}
        `;
        if (subOrders.every((sub) => sub.delivery_status === "delivered")) {
          await tx`UPDATE orders SET status = 'delivered' WHERE id = ${row.order_id} AND status <> 'cancelled'`;
        }

        completed.push({
          orderId: Number(row.order_id),
          shopId: Number(row.shop_id),
          buyerId: Number(row.buyer_id),
          releaseStatus,
          amount: Number(updated.payout_amount || 0),
        });
      }
      return completed;
    });

    for (const row of processed) {
      try {
        const [vendorUser] = await sql`
          SELECT u.id FROM users u JOIN shops s ON s.vendor_id = u.id
          WHERE s.id = ${row.shopId} LIMIT 1
        `;
        if (vendorUser && row.releaseStatus === "released") {
          await createNotification({
            userId: vendorUser.id,
            type: "payout_released",
            title: `Reversement disponible — ${row.amount.toLocaleString("fr-FR")} FCFA`,
            body: "Le délai de 72 heures est terminé sans signalement. Votre solde est disponible dans l'espace Revenus ; le transfert Mobile Money reste une demande manuelle.",
            link: "/vendor/revenue",
            data: { orderId: row.orderId, shopId: row.shopId },
          });
        }
      } catch (err) {
        console.error("[cron/auto-confirm] notification vendeur:", err.message);
      }

      try {
        await createNotification({
          userId: row.buyerId,
          type: "order_delivered",
          title: `Fenêtre de vérification terminée — commande #${row.orderId}`,
          body: row.releaseStatus === "released"
            ? "Aucun signalement n'a été enregistré pendant les 72 heures suivant la notification de remise. Le solde vendeur est désormais disponible. Vos droits légaux de réclamation et de garantie restent applicables."
            : "Cette ancienne commande avec paiement à la livraison a été confirmée automatiquement pour son traitement historique.",
          link: "/orders",
          data: { orderId: row.orderId, shopId: row.shopId },
        });
      } catch (err) {
        console.error("[cron/auto-confirm] notification acheteur:", err.message);
      }
    }

    return Response.json({ ok: true, autoReleased: processed.length });
  } catch (err) {
    console.error("[cron/auto-confirm]", err);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

export async function GET(request) {
  return POST(request);
}
