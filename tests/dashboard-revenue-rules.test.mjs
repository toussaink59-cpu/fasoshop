import test from "node:test";
import assert from "node:assert/strict";
import {
  RECOGNIZED_ORDER_REVENUE_SQL,
  RECOGNIZED_LEDGER_REVENUE_SQL,
  VENDOR_OPERATIONAL_ORDER_SQL,
  isRecognizedRevenueOrder,
  isRecognizedLedgerRevenue,
  isVendorOperationalOrder,
} from "../lib/dashboard/revenue-rules.mjs";

test("Mobile Money non payé ne constitue jamais du chiffre d'affaires", () => {
  assert.equal(isRecognizedRevenueOrder({
    status: "pending", payment_method: "mobile_money", payment_status: "pending",
  }), false);
});

test("une commande Mobile Money payée est reconnue", () => {
  assert.equal(isRecognizedRevenueOrder({
    status: "paid", payment_method: "mobile_money", payment_status: "paid",
  }), true);
});

test("une commande annulée après une tentative de paiement tardive reste exclue du CA", () => {
  assert.equal(isRecognizedRevenueOrder({
    status: "cancelled", payment_method: "mobile_money", payment_status: "paid",
  }), false);
});

test("une ancienne commande COD n'est reconnue en CA qu'après livraison", () => {
  assert.equal(isRecognizedRevenueOrder({
    status: "shipped", payment_method: "cod", payment_status: "pending",
  }), false);
  assert.equal(isRecognizedRevenueOrder({
    status: "delivered", payment_method: "cod", payment_status: "pending",
  }), true);
});

test("un ledger annulé est exclu du chiffre d'affaires vendeur", () => {
  const order = { status: "delivered", payment_method: "mobile_money", payment_status: "paid" };
  assert.equal(isRecognizedLedgerRevenue({ order, ledger: { status: "due" } }), true);
  assert.equal(isRecognizedLedgerRevenue({ order, ledger: { status: "voided" } }), false);
});

test("les commandes COD historiques restent opérationnelles pour le vendeur", () => {
  assert.equal(isVendorOperationalOrder({
    status: "pending", payment_method: "cod", payment_status: "pending",
  }), true);
});

test("une commande Mobile Money en attente de paiement ne peut pas être préparée", () => {
  assert.equal(isVendorOperationalOrder({
    status: "pending", payment_method: "mobile_money", payment_status: "pending",
  }), false);
});

test("une commande annulée ne reste pas opérationnelle même si elle a été payée", () => {
  assert.equal(isVendorOperationalOrder({
    status: "cancelled", payment_method: "mobile_money", payment_status: "paid",
  }), false);
});

test("les prédicats SQL partagés portent les mêmes règles que les fonctions testées", () => {
  assert.match(RECOGNIZED_ORDER_REVENUE_SQL, /o\.payment_status = 'paid'/);
  assert.match(RECOGNIZED_ORDER_REVENUE_SQL, /o\.payment_method = 'cod' AND o\.status = 'delivered'/);
  assert.match(RECOGNIZED_LEDGER_REVENUE_SQL, /l\.status <> 'voided'/);
  assert.match(VENDOR_OPERATIONAL_ORDER_SQL, /o\.payment_status = 'paid' OR o\.payment_method = 'cod'/);
});
