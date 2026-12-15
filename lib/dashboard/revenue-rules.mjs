/**
 * Règles communes de reconnaissance du chiffre d'affaires.
 *
 * Mobile Money : seule une commande effectivement payée et non annulée est
 * comptée. COD : seules les anciennes commandes historiques livrées sont
 * comptées (le COD n'est plus accepté pour les nouvelles commandes).
 */
export const RECOGNIZED_ORDER_REVENUE_SQL = `(
  o.status IN ('paid', 'shipped', 'delivered')
  AND (
    o.payment_status = 'paid'
    OR (o.payment_method = 'cod' AND o.status = 'delivered')
  )
)`;

/**
 * Solde suspendu : litige ouvert ou demande de retour active sur la vente.
 * Alias attendus : scl (shop_commission_ledger) et o (orders).
 * Même règle que le blocage serveur des demandes de retrait et des versements.
 */
export const FROZEN_PAYOUT_SQL = `(
  COALESCE(o.dispute_open, FALSE)
  OR EXISTS (
    SELECT 1 FROM order_return_requests rr
    WHERE rr.order_id = scl.order_id AND rr.shop_id = scl.shop_id
      AND rr.status IN ('submitted', 'under_review', 'accepted')
  )
)`;

export const RECOGNIZED_LEDGER_REVENUE_SQL = `(
  l.status <> 'voided'
  AND ${RECOGNIZED_ORDER_REVENUE_SQL}
)`;

/**
 * Une commande COD historique reste traitable par le vendeur.
 * Une commande Mobile Money ne devient opérationnelle qu'après paiement.
 */
export const VENDOR_OPERATIONAL_ORDER_SQL = `(
  o.status <> 'cancelled'
  AND (o.payment_status = 'paid' OR o.payment_method = 'cod')
)`;

export function isRecognizedRevenueOrder(order) {
  if (!order || !["paid", "shipped", "delivered"].includes(order.status)) return false;
  if (order.payment_status === "paid") return true;
  return order.payment_method === "cod" && order.status === "delivered";
}

export function isRecognizedLedgerRevenue({ order, ledger }) {
  return Boolean(ledger && ledger.status !== "voided" && isRecognizedRevenueOrder(order));
}

export function isVendorOperationalOrder(order) {
  return Boolean(
    order &&
    order.status !== "cancelled" &&
    (order.payment_status === "paid" || order.payment_method === "cod")
  );
}

/**
 * Variante du filtre financier pour les requêtes qui nomment
 * shop_commission_ledger avec l'alias "scl".
 */
export const RECOGNIZED_SCL_REVENUE_SQL = `(
  scl.status <> 'voided'
  AND ${RECOGNIZED_ORDER_REVENUE_SQL}
)`;
