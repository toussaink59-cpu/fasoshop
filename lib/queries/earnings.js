import sql from "@/lib/db";
import { RECOGNIZED_SCL_REVENUE_SQL, FROZEN_PAYOUT_SQL } from "@/lib/dashboard/revenue-rules.mjs";

// La colonne payout_request_id vient de la migration 039. Sur un environnement qui
// n'a pas encore cette migration, les totaux restent calculables : aucun retrait ne
// peut y être « demandé », seule la part « demandée » vaut alors 0. Le suspendu
// (retour/litige) ne dépend pas de la 039. Un avertissement est journalisé.
let ledgerHasPayoutRequestColumn = null;
async function requestedFilter() {
  if (ledgerHasPayoutRequestColumn === null) {
    const rows = await sql`
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'shop_commission_ledger'
        AND column_name = 'payout_request_id'
    `;
    ledgerHasPayoutRequestColumn = rows.length > 0;
    if (!ledgerHasPayoutRequestColumn) {
      console.warn("[earnings] migration 039 absente : colonne payout_request_id introuvable, retraits demandés non comptés.");
    }
  }
  return ledgerHasPayoutRequestColumn ? "(payout_request_id IS NOT NULL)" : "FALSE";
}

// Gains du vendeur connecté (séquestrés / libérés / payés)
export async function getVendorEarnings(shopId) {
  try {
  const recognizedRevenueFilter = sql.unsafe(RECOGNIZED_SCL_REVENUE_SQL);
  const frozenFilter = sql.unsafe(FROZEN_PAYOUT_SQL);
  const requestedSql = await requestedFilter();
  const isRequested = sql.unsafe(requestedSql);
  const notRequested = sql.unsafe(`NOT ${requestedSql}`);

  const [stats] = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN payout_status = 'held' THEN payout_amount ELSE 0 END), 0) AS held_amount,
      COUNT(CASE WHEN payout_status = 'held' THEN 1 END) AS held_count,
      COALESCE(SUM(CASE WHEN payout_status = 'released' THEN payout_amount ELSE 0 END), 0) AS released_amount,
      COUNT(CASE WHEN payout_status = 'released' THEN 1 END) AS released_count,
      COALESCE(SUM(CASE WHEN payout_status = 'released' AND NOT ${frozenFilter} AND ${notRequested} THEN payout_amount ELSE 0 END), 0) AS available_amount,
      COUNT(CASE WHEN payout_status = 'released' AND NOT ${frozenFilter} AND ${notRequested} THEN 1 END) AS available_count,
      COALESCE(SUM(CASE WHEN payout_status = 'released' AND NOT ${frozenFilter} AND ${isRequested} THEN payout_amount ELSE 0 END), 0) AS requested_amount,
      COUNT(CASE WHEN payout_status = 'released' AND NOT ${frozenFilter} AND ${isRequested} THEN 1 END) AS requested_count,
      COALESCE(SUM(CASE WHEN payout_status = 'released' AND ${frozenFilter} THEN payout_amount ELSE 0 END), 0) AS frozen_amount,
      COUNT(CASE WHEN payout_status = 'released' AND ${frozenFilter} THEN 1 END) AS frozen_count,
      COALESCE(SUM(CASE WHEN payout_status = 'paid' THEN payout_amount ELSE 0 END), 0) AS paid_amount,
      COUNT(CASE WHEN payout_status = 'paid' THEN 1 END) AS paid_count,
      COALESCE(SUM(gross_amount), 0) AS total_gross,
      COALESCE(SUM(commission_amount), 0) AS total_commission
    FROM shop_commission_ledger scl
    JOIN orders o ON o.id = scl.order_id
    WHERE scl.shop_id = ${shopId}
      AND ${recognizedRevenueFilter}
      AND scl.delivery_status <> 'cancelled'
  `;
  return stats;
  } catch (err) {
    console.error('[earnings.js:getVendorEarnings] DB error:', err.message);
    return null;
  }
}

// Commissions Kimoxa globales (pour l'admin)
export async function getAdminEarnings() {
  try {
  const recognizedRevenueFilter = sql.unsafe(RECOGNIZED_SCL_REVENUE_SQL);
  const frozenFilter = sql.unsafe(FROZEN_PAYOUT_SQL);
  const requestedSql = await requestedFilter();
  const isRequested = sql.unsafe(requestedSql);
  const notRequested = sql.unsafe(`NOT ${requestedSql}`);

  const [stats] = await sql`
    SELECT
      COALESCE(SUM(commission_amount), 0) AS total_commission,
      COALESCE(SUM(CASE WHEN payout_status = 'held' THEN payout_amount ELSE 0 END), 0) AS held_amount,
      COUNT(CASE WHEN payout_status = 'held' THEN 1 END) AS held_count,
      COALESCE(SUM(CASE WHEN payout_status = 'released' THEN payout_amount ELSE 0 END), 0) AS released_amount,
      COUNT(CASE WHEN payout_status = 'released' THEN 1 END) AS released_count,
      COALESCE(SUM(CASE WHEN payout_status = 'released' AND NOT ${frozenFilter} AND ${notRequested} THEN payout_amount ELSE 0 END), 0) AS available_amount,
      COUNT(CASE WHEN payout_status = 'released' AND NOT ${frozenFilter} AND ${notRequested} THEN 1 END) AS available_count,
      COALESCE(SUM(CASE WHEN payout_status = 'released' AND NOT ${frozenFilter} AND ${isRequested} THEN payout_amount ELSE 0 END), 0) AS requested_amount,
      COUNT(CASE WHEN payout_status = 'released' AND NOT ${frozenFilter} AND ${isRequested} THEN 1 END) AS requested_count,
      COALESCE(SUM(CASE WHEN payout_status = 'released' AND ${frozenFilter} THEN payout_amount ELSE 0 END), 0) AS frozen_amount,
      COUNT(CASE WHEN payout_status = 'released' AND ${frozenFilter} THEN 1 END) AS frozen_count,
      COALESCE(SUM(CASE WHEN payout_status = 'paid' THEN payout_amount ELSE 0 END), 0) AS paid_amount,
      COALESCE(SUM(gross_amount), 0) AS total_gross
    FROM shop_commission_ledger scl
    JOIN orders o ON o.id = scl.order_id
    WHERE ${recognizedRevenueFilter}
      AND scl.delivery_status <> 'cancelled'
  `;
  return stats;
  } catch (err) {
    console.error('[earnings.js:getAdminEarnings] DB error:', err.message);
    return null;
  }
}
