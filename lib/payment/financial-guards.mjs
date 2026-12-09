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
  if (order.payment_method !== "mobile_money") return true;
  return order.payment_status === "paid" && hasSuccessfulPayment === true;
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
