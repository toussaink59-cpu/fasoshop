export const ORDER_PAYMENT_WINDOW_HOURS = 24;
export const ORDER_PAYMENT_WINDOW_MS = ORDER_PAYMENT_WINDOW_HOURS * 60 * 60 * 1000;

/**
 * An unpaid order may be cancelled only after its payment deadline and only
 * when no payment is confirmed or still unresolved at the provider.
 *
 * An "initiated" payment is deliberately protected: it can represent money
 * already collected while the provider webhook is delayed. It must first be
 * reconciled to a final status before the order can be cancelled.
 */
export function isOrderPaymentExpirationDue({
  status,
  paymentMethod,
  paymentStatus,
  createdAt,
  expiresAt,
  paymentStatuses = [],
  hasPaidLedger = false,
  now = new Date(),
}) {
  if (
    paymentMethod !== "mobile_money" ||
    status !== "pending" ||
    paymentStatus === "paid" ||
    hasPaidLedger
  ) {
    return false;
  }

  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const explicitDeadline = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const createdAtMs = Date.parse(createdAt);
  const deadlineMs = Number.isFinite(explicitDeadline)
    ? explicitDeadline
    : createdAtMs + ORDER_PAYMENT_WINDOW_MS;

  if (!Number.isFinite(nowMs) || !Number.isFinite(deadlineMs) || deadlineMs > nowMs) {
    return false;
  }

  return !paymentStatuses.some((paymentStatusValue) =>
    ["initiated", "success"].includes(String(paymentStatusValue).toLowerCase())
  );
}
