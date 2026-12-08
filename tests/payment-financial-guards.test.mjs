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
import {
  parseLigdicashCallbackBody,
  getLigdicashTransactionId,
  normalizeLigdicashStatus,
  getLigdicashConfirmedAmount,
  getLigdicashConfirmedTransactionId,
} from "../lib/payment/ligdicash-protocol.mjs";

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

test("une commande à paiement à la livraison ne peut pas être expédiée", () => {
  assert.equal(
    canShipOrder({ status: "pending", payment_method: "cod", payment_status: "pending" }, false),
    false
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

test("LigdiCash extrait le transaction_id du custom_data officiel", () => {
  const payload = {
    custom_data: [
      { keyof_customdata: "hash", valueof_customdata: "ignore-me" },
      { keyof_customdata: "transaction_id", valueof_customdata: "KMX-42-abc" },
    ],
    status: "completed",
    amount: 100,
  };
  assert.equal(getLigdicashTransactionId(payload), "KMX-42-abc");
});

test("LigdiCash ne fait pas confiance à external_id seul", () => {
  assert.equal(getLigdicashTransactionId({ external_id: "KMX-42-abc" }), null);
  assert.equal(getLigdicashTransactionId({
    custom_data: [{ keyof_customdata: "transaction_id", valueof_customdata: " " }],
  }), null);
});

test("LigdiCash parse le callback JSON et ses métadonnées en tableau", () => {
  const payload = parseLigdicashCallbackBody(JSON.stringify({
    custom_data: [{ keyof_customdata: "transaction_id", valueof_customdata: "KMX-1" }],
  }), "application/json");
  assert.equal(getLigdicashTransactionId(payload), "KMX-1");
});

test("LigdiCash parse custom_data JSON stringifié en application/x-www-form-urlencoded", () => {
  const customData = JSON.stringify([
    { keyof_customdata: "transaction_id", valueof_customdata: "KMX-2" },
  ]);
  const form = new URLSearchParams({ status: "completed", custom_data: customData });
  const payload = parseLigdicashCallbackBody(form.toString(), "application/x-www-form-urlencoded");
  assert.equal(getLigdicashTransactionId(payload), "KMX-2");
});

test("LigdiCash normalise uniquement les trois statuts officiels", () => {
  assert.equal(normalizeLigdicashStatus("completed"), "success");
  assert.equal(normalizeLigdicashStatus("notcompleted"), "failed");
  assert.equal(normalizeLigdicashStatus("pending"), "pending");
  assert.equal(normalizeLigdicashStatus("success"), "unknown");
  assert.equal(normalizeLigdicashStatus("expired"), "unknown");
});

test("LigdiCash lit le montant confirmé par l'API, pas celui du callback", () => {
  assert.equal(getLigdicashConfirmedAmount({ amount: 1250, montant: 1250 }), 1250);
  assert.equal(getLigdicashConfirmedAmount({ montant: 1250 }), 1250);
  assert.equal(getLigdicashConfirmedAmount({ amount: "invalid" }), null);
  assert.equal(getLigdicashConfirmedAmount({ amount: 0 }), null);
});

test("LigdiCash lie la confirmation à l'identifiant marchand retourné", () => {
  assert.equal(getLigdicashConfirmedTransactionId({
    external_id: "KMX-21-abc",
    custom_data: [{ keyof_customdata: "transaction_id", valueof_customdata: "KMX-21-abc" }],
  }), "KMX-21-abc");
  assert.equal(getLigdicashConfirmedTransactionId({
    external_id: "KMX-22-def",
  }), "KMX-22-def");
  assert.equal(getLigdicashConfirmedTransactionId({
    custom_data: [{ keyof_customdata: "logfile", valueof_customdata: "ignore" }],
  }), null);
});
