import test from "node:test";
import assert from "node:assert/strict";
import {
  canShipOrder,
  getExistingPaymentAttemptState,
  getSuccessfulPaymentOrderOutcome,
  normalizeMobileMoneyProvider,
  normalizeProviderEventStatus,
  isProviderInitiationFailureRetryable,
  isSupportedOrderPaymentMethod,
  isSandboxEnabledForEnvironment,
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


test("seul Mobile Money est accepté pour une nouvelle commande", () => {
  assert.equal(isSupportedOrderPaymentMethod("mobile_money"), true);
  assert.equal(isSupportedOrderPaymentMethod("cod"), false);
  assert.equal(isSupportedOrderPaymentMethod(""), false);
});

test("la simulation sandbox est désactivée sans drapeau explicite", () => {
  assert.equal(isSandboxEnabledForEnvironment({
    nodeEnv: "development",
    vercelEnv: undefined,
    allowSandboxSimulation: "0",
    allowSandboxInProd: "0",
  }), false);
});

test("la simulation sandbox reste utilisable en local avec le drapeau", () => {
  assert.equal(isSandboxEnabledForEnvironment({
    nodeEnv: "development",
    vercelEnv: undefined,
    allowSandboxSimulation: "1",
    allowSandboxInProd: "0",
  }), true);
});

test("Vercel Preview peut simuler uniquement avec les deux drapeaux explicites", () => {
  assert.equal(isSandboxEnabledForEnvironment({
    nodeEnv: "production",
    vercelEnv: "preview",
    allowSandboxSimulation: "1",
    allowSandboxInProd: "1",
  }), true);
  assert.equal(isSandboxEnabledForEnvironment({
    nodeEnv: "production",
    vercelEnv: "preview",
    allowSandboxSimulation: "1",
    allowSandboxInProd: "0",
  }), false);
});

test("la simulation sandbox est toujours refusée sur Vercel Production", () => {
  assert.equal(isSandboxEnabledForEnvironment({
    nodeEnv: "production",
    vercelEnv: "production",
    allowSandboxSimulation: "1",
    allowSandboxInProd: "1",
  }), false);
});


test("la sandbox est refusée sur Vercel Production même hors NODE_ENV production", () => {
  assert.equal(isSandboxEnabledForEnvironment({
    nodeEnv: "test",
    vercelEnv: "production",
    allowSandboxSimulation: "1",
    allowSandboxInProd: "1",
  }), false);
});
