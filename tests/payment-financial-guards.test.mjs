import test from "node:test";
import assert from "node:assert/strict";
import {
  canShipOrder,
  getExistingPaymentAttemptState,
  getSuccessfulPaymentOrderOutcome,
  getVendorCancellationBlockReason,
  isSupportedOrderPaymentMethod,
  normalizeMobileMoneyProvider,
  normalizeProviderEventStatus,
  isProviderInitiationFailureRetryable,
} from "../lib/payment/financial-guards.mjs";
import { isRecognizedRevenueOrder, isRecognizedLedgerRevenue } from "../lib/dashboard/revenue-rules.mjs";
import {
  initiateLigdicash,
  confirmLigdicashPayment,
} from "../lib/payment/adapters/ligdicash.js";
import {
  parseLigdicashCallbackBody,
  getLigdicashTransactionId,
  normalizeLigdicashStatus,
  getLigdicashConfirmedAmount,
  getLigdicashConfirmedTransactionId,
} from "../lib/payment/ligdicash-protocol.mjs";

test("seules les commandes effectivement payées comptent dans le chiffre d'affaires", () => {
  assert.equal(
    isRecognizedRevenueOrder({ status: "pending", payment_method: "mobile_money", payment_status: "pending" }),
    false
  );
  assert.equal(
    isRecognizedRevenueOrder({ status: "paid", payment_method: "mobile_money", payment_status: "paid" }),
    true
  );
  assert.equal(
    isRecognizedRevenueOrder({ status: "delivered", payment_method: "cod", payment_status: "pending" }),
    true
  );
  assert.equal(
    isRecognizedRevenueOrder({ status: "shipped", payment_method: "cod", payment_status: "pending" }),
    false
  );
  assert.equal(
    isRecognizedRevenueOrder({ status: "cancelled", payment_method: "mobile_money", payment_status: "paid" }),
    false
  );
});

test("un ledger annulé ou voided ne compte pas dans le chiffre d'affaires", () => {
  const order = { status: "delivered", payment_method: "mobile_money", payment_status: "paid" };
  assert.equal(isRecognizedLedgerRevenue({ order, ledger: { status: "active" } }), true);
  assert.equal(isRecognizedLedgerRevenue({ order, ledger: { status: "voided" } }), false);
  assert.equal(isRecognizedLedgerRevenue({ order: { ...order, status: "pending" }, ledger: { status: "active" } }), false);
});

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

test("une ancienne commande à paiement à la livraison reste expédiable", () => {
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

test("LigdiCash crée une facture avec les deux identifiants officiels et conserve le token", async (t) => {
  const oldKey = process.env.LIGDICASH_API_KEY;
  const oldToken = process.env.LIGDICASH_API_TOKEN;
  const oldFetch = globalThis.fetch;
  let captured;

  process.env.LIGDICASH_API_KEY = "test-api-key";
  process.env.LIGDICASH_API_TOKEN = "test-api-token";
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return new Response(JSON.stringify({
      response_code: "00",
      token: "provider-confirm-token",
      response_text: "https://app.ligdicash.com/pay/invoice/test",
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  t.after(() => {
    if (oldKey === undefined) delete process.env.LIGDICASH_API_KEY;
    else process.env.LIGDICASH_API_KEY = oldKey;
    if (oldToken === undefined) delete process.env.LIGDICASH_API_TOKEN;
    else process.env.LIGDICASH_API_TOKEN = oldToken;
    globalThis.fetch = oldFetch;
  });

  const result = await initiateLigdicash({
    transactionId: "KMX-500-test",
    amount: 2500,
    description: "Commande KIMOXA #500",
    customerPhoneNumber: "+22670000000",
    customerFullName: "Client Test",
    customerEmail: "client@example.test",
    notifyUrl: "https://kimoxa.example/api/payments/ligdicash/webhook",
    returnUrl: "https://kimoxa.example/orders?paid=500",
    cancelUrl: "https://kimoxa.example/orders?payment=cancelled",
    orderId: 500,
  });

  assert.equal(captured.url, "https://app.ligdicash.com/pay/v01/redirect/checkout-invoice/create");
  const headers = new Headers(captured.options.headers);
  assert.equal(headers.get("Apikey"), "test-api-key");
  assert.equal(headers.get("Authorization"), "Bearer test-api-token");

  const payload = JSON.parse(captured.options.body);
  assert.equal(payload.commande.invoice.total_amount, 2500);
  assert.equal(payload.commande.invoice.devise, "XOF");
  assert.equal(payload.commande.invoice.customer, "");
  assert.equal(payload.commande.invoice.external_id, "");
  assert.equal(payload.commande.invoice.otp, "");
  assert.equal(payload.commande.custom_data.transaction_id, "KMX-500-test");
  assert.equal(payload.commande.actions.callback_url, "https://kimoxa.example/api/payments/ligdicash/webhook");
  assert.equal(result.paymentUrl, "https://app.ligdicash.com/pay/invoice/test");
  assert.equal(result.providerData.providerToken, "provider-confirm-token");
});

test("LigdiCash refuse les URLs de callback non HTTPS avant tout appel réseau", async (t) => {
  const oldKey = process.env.LIGDICASH_API_KEY;
  const oldToken = process.env.LIGDICASH_API_TOKEN;
  const oldFetch = globalThis.fetch;
  let fetchCalled = false;

  process.env.LIGDICASH_API_KEY = "test-api-key";
  process.env.LIGDICASH_API_TOKEN = "test-api-token";
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("fetch should not be called");
  };

  t.after(() => {
    if (oldKey === undefined) delete process.env.LIGDICASH_API_KEY;
    else process.env.LIGDICASH_API_KEY = oldKey;
    if (oldToken === undefined) delete process.env.LIGDICASH_API_TOKEN;
    else process.env.LIGDICASH_API_TOKEN = oldToken;
    globalThis.fetch = oldFetch;
  });

  await assert.rejects(
    initiateLigdicash({
      transactionId: "KMX-501-test",
      amount: 1000,
      customerPhoneNumber: "+22670000000",
      notifyUrl: "http://localhost:3000/api/payments/ligdicash/webhook",
      returnUrl: "https://kimoxa.example/orders",
    }),
    /HTTPS publique/
  );
  assert.equal(fetchCalled, false);
});

test("LigdiCash confirme un paiement avec le token conservé côté serveur", async (t) => {
  const oldKey = process.env.LIGDICASH_API_KEY;
  const oldToken = process.env.LIGDICASH_API_TOKEN;
  const oldFetch = globalThis.fetch;
  let captured;

  process.env.LIGDICASH_API_KEY = "test-api-key";
  process.env.LIGDICASH_API_TOKEN = "test-api-token";
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return new Response(JSON.stringify({
      response_code: "00",
      status: "completed",
      amount: 2500,
      external_id: "KMX-500-test",
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  t.after(() => {
    if (oldKey === undefined) delete process.env.LIGDICASH_API_KEY;
    else process.env.LIGDICASH_API_KEY = oldKey;
    if (oldToken === undefined) delete process.env.LIGDICASH_API_TOKEN;
    else process.env.LIGDICASH_API_TOKEN = oldToken;
    globalThis.fetch = oldFetch;
  });

  const result = await confirmLigdicashPayment({ providerToken: "provider-confirm-token" });
  const url = new URL(captured.url);
  const headers = new Headers(captured.options.headers);
  assert.equal(url.origin, "https://app.ligdicash.com");
  assert.equal(url.pathname, "/pay/v01/redirect/checkout-invoice/confirm/");
  assert.equal(url.searchParams.get("invoiceToken"), "provider-confirm-token");
  assert.equal(captured.options.method, "GET");
  assert.equal(headers.get("Authorization"), "Bearer test-api-token");
  assert.equal(result.status, "completed");
  assert.equal(result.amount, 2500);
  assert.equal(result.transactionId, "KMX-500-test");
});

test("LigdiCash garde une transaction en attente tant que la confirmation API renvoie pending", async (t) => {
  const oldKey = process.env.LIGDICASH_API_KEY;
  const oldToken = process.env.LIGDICASH_API_TOKEN;
  const oldFetch = globalThis.fetch;

  process.env.LIGDICASH_API_KEY = "test-api-key";
  process.env.LIGDICASH_API_TOKEN = "test-api-token";
  globalThis.fetch = async () => new Response(JSON.stringify({
    response_code: "00",
    status: "pending",
    amount: 2500,
    external_id: "KMX-500-test",
  }), { status: 200, headers: { "Content-Type": "application/json" } });

  t.after(() => {
    if (oldKey === undefined) delete process.env.LIGDICASH_API_KEY;
    else process.env.LIGDICASH_API_KEY = oldKey;
    if (oldToken === undefined) delete process.env.LIGDICASH_API_TOKEN;
    else process.env.LIGDICASH_API_TOKEN = oldToken;
    globalThis.fetch = oldFetch;
  });

  const result = await confirmLigdicashPayment({ providerToken: "provider-confirm-token" });
  assert.equal(result.status, "pending");
  assert.equal(result.amount, 2500);
});



test("seul Mobile Money est accepté pour les nouvelles commandes", () => {
  assert.equal(isSupportedOrderPaymentMethod("mobile_money"), true);
  assert.equal(isSupportedOrderPaymentMethod("cod"), false);
  assert.equal(isSupportedOrderPaymentMethod("COD"), false);
});
