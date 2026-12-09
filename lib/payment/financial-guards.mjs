/**
 * Petits garde-fous financiers purs, partagés entre les routes et les tests.
 * Aucun accès réseau ou base de données dans ce module.
 */

export function getExistingPaymentAttemptState(payments = []) {
  const statuses = payments.map((payment) => String(payment?.status || "").toLowerCase());
  if (statuses.includes("success")) return "already_paid";
  if (statuses.includes("initiated")) return "in_progress";
  return "retry_allowed";
}

export function canShipOrder(order, hasSuccessfulPayment) {
  if (!order || order.status === "cancelled") return false;
  // Les anciennes commandes COD restent expédiables ; les nouvelles commandes COD sont interdites.
  if (order.payment_method === "cod") return true;
  return (
    order.payment_method === "mobile_money" &&
    order.payment_status === "paid" &&
    hasSuccessfulPayment === true
  );
}

/**
 * Une annulation vendeur n'est sûre que lorsqu'aucun paiement n'est confirmé
 * et qu'aucune tentative fournisseur n'est encore en cours.
 *
 * Les deux indicateurs sont lus sous verrou de la commande par la route.
 * Une tentative initiée est bloquante : un webhook tardif pourrait confirmer
 * l'argent après l'annulation. Les tentatives explicitement échouées ne bloquent
 * pas l'annulation.
 */
export function getVendorCancellationBlockReason(order) {
  if (!order) return "order_missing";

  if (order.payment_status === "paid" || order.hasSuccessfulPayment === true) {
    return "payment_confirmed";
  }

  if (order.hasInitiatedPayment === true) {
    return "payment_in_progress";
  }

  return null;
}

export function getSuccessfulPaymentOrderOutcome(orderStatus) {
  if (orderStatus === "pending") return "apply_payment";
  if (orderStatus === "cancelled") return "manual_review_cancelled";
  return "manual_review_order_state";
}

export function normalizeMobileMoneyProvider(provider, legacyOperator) {
  const value = String(provider || legacyOperator || "").trim().toLowerCase();
  if (value === "orange" || value === "orange_money") return "orange_money";
  if (value === "moov" || value === "moov_money") return "moov_money";
  return null;
}

export function normalizeProviderEventStatus(value, statusMap) {
  const key = String(value ?? "").trim().toLowerCase();
  return statusMap[key] || "unknown";
}

export function isProviderInitiationFailureRetryable(error) {
  return error?.safeToRetry === true;
}


/**
 * KIMOXA n'accepte plus le paiement à la livraison pour les nouvelles commandes.
 * Les lignes COD historiques restent uniquement consultables/traitables comme historique.
 */
export function isSupportedOrderPaymentMethod(value) {
  return String(value || "").trim().toLowerCase() === "mobile_money";
}
