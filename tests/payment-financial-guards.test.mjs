import test from "node:test";
import assert from "node:assert/strict";
import {
  canShipOrder,
  getExistingPaymentAttemptState,
  getSuccessfulPaymentOrderOutcome,
  getVendorCancellationBlockReason,
  normalizeMobileMoneyProvider,
  normalizeProviderEventStatus,
  isProviderInitiationFailureRetryable,
} from "../lib/payment/financial-guards.mjs";

test("une tentative initiée empêche une seconde initiation", () => {
  assert.equal(getExistingPaymentAttemptState([{ status: "initiated" }]), "in_progress");
});

test("un paiement réussi empêche toute nouvelle initiation", () => {
  assert.equal(
    getExistingPaymentAttemptState([{ status: "failed" }, { status: "success" }]),
    "already_paid"
  );
});

test("une tentative échouée peut être retentée", () => {
  assert.equal(getExistingPaymentAttemptState([{ status: "failed" }]), "retry_allowed");
});

test("une commande Mobile Money non payée ne peut pas être expédiée", () => {
  assert.equal(
    canShipOrder({ status: "paid", payment_method: "mobile_money", payment_status: "pending" }, false),
    false
  );
});

test("une commande Mobile Money payée exige aussi une transaction réussie", () => {
  const order = { status: "paid", payment_method: "mobile_money", payment_status: "paid" };
  assert.equal(canShipOrder(order, false), false);
  assert.equal(canShipOrder(order, true), true);
});

test("le paiement à la livraison n'est pas bloqué par le garde-fou Mobile Money", () => {
  assert.equal(
    canShipOrder({ status: "pending", payment_method: "cod", payment_status: "pending" }, false),
    true
  );
});

test("une commande annulée ne peut jamais être expédiée", () => {
  assert.equal(
    canShipOrder({ status: "cancelled", payment_method: "cod", payment_status: "pending" }, false),
    false
  );
});

test("une annulation vendeur est bloquée si la commande est marquée payée", () => {
  assert.equal(
    getVendorCancellationBlockReason({ payment_status: "paid" }),
    "payment_confirmed"
  );
});

test("une annulation vendeur est bloquée si un paiement réussi existe même si le flag est incohérent", () => {
  assert.equal(
    getVendorCancellationBlockReason({
      payment_status: "pending",
      hasSuccessfulPayment: true,
      hasInitiatedPayment: false,
    }),
    "payment_confirmed"
  );
});

test("une annulation vendeur est bloquée pendant une tentative de paiement initiée", () => {
  assert.equal(
    getVendorCancellationBlockReason({
      payment_status: "pending",
      hasSuccessfulPayment: false,
      hasInitiatedPayment: true,
    }),
    "payment_in_progress"
  );
});

test("une tentative de paiement explicitement échouée ne bloque pas l'annulation", () => {
  assert.equal(
    getVendorCancellationBlockReason({
      payment_status: "pending",
      hasSuccessfulPayment: false,
      hasInitiatedPayment: false,
    }),
    null
  );
});

test("une commande sans données ne peut pas être considérée comme annulable", () => {
  assert.equal(getVendorCancellationBlockReason(null), "order_missing");
});

test("une réussite sur commande en attente peut suivre le flux normal", () => {
  assert.equal(getSuccessfulPaymentOrderOutcome("pending"), "apply_payment");
});

test("une réussite sur commande annulée demande une revue manuelle", () => {
  assert.equal(getSuccessfulPaymentOrderOutcome("cancelled"), "manual_review_cancelled");
});

test("une réussite sur un autre état n'est pas appliquée automatiquement", () => {
  assert.equal(getSuccessfulPaymentOrderOutcome("shipped"), "manual_review_order_state");
});

test("l'opérateur legacy est pris en charge et normalisé", () => {
  assert.equal(normalizeMobileMoneyProvider(null, "moov_money"), "moov_money");
  assert.equal(normalizeMobileMoneyProvider("orange", "moov_money"), "orange_money");
  assert.equal(normalizeMobileMoneyProvider(null, null), null);
});

test("un statut fournisseur inconnu reste inconnu, jamais transformé en échec", () => {
  const map = { success: "success", failed: "failed", "00": "success" };
  assert.equal(normalizeProviderEventStatus("PENDING", map), "unknown");
  assert.equal(normalizeProviderEventStatus("00", map), "success");
  assert.equal(normalizeProviderEventStatus("FAILED", map), "failed");
});

test("seul un refus explicite permet de réessayer l'initiation", () => {
  assert.equal(isProviderInitiationFailureRetryable({ safeToRetry: true }), true);
  assert.equal(isProviderInitiationFailureRetryable(new Error("network timeout")), false);
});
