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


/**
 * KIMOXA n'accepte plus le paiement à la livraison pour les nouvelles commandes.
 * Les lignes COD historiques restent présentes uniquement pour leur suivi.
 */
export function isSupportedOrderPaymentMethod(value) {
  return String(value || "").trim().toLowerCase() === "mobile_money";
}

/**
 * Sandbox autorisée en local/test. Sur Vercel, NODE_ENV vaut aussi "production"
 * en Preview : on n'y ouvre la simulation qu'avec les deux drapeaux explicites.
 * Un déploiement Vercel Production ne peut jamais activer la sandbox.
 */
export function isSandboxEnabledForEnvironment({
  nodeEnv,
  vercelEnv,
  allowSandboxSimulation,
  allowSandboxInProd,
}) {
  if (allowSandboxSimulation !== "1") return false;
  if (vercelEnv === "production") return false;
  if (nodeEnv !== "production") return true;
  return vercelEnv === "preview" && allowSandboxInProd === "1";
}
