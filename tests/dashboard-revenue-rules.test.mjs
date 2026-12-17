import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  RECOGNIZED_ORDER_REVENUE_SQL,
  RECOGNIZED_LEDGER_REVENUE_SQL,
  RECOGNIZED_SCL_REVENUE_SQL,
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
  assert.match(RECOGNIZED_SCL_REVENUE_SQL, /scl\.status <> 'voided'/);
  assert.match(VENDOR_OPERATIONAL_ORDER_SQL, /o\.payment_status = 'paid' OR o\.payment_method = 'cod'/);
});


test("une commande Mobile Money non payée reste exclue même avec une écriture séquestrée", () => {
  const order = {
    status: "pending",
    payment_method: "mobile_money",
    payment_status: "pending",
  };
  const ledger = { status: "due", payout_status: "held" };
  assert.equal(isRecognizedLedgerRevenue({ order, ledger }), false);
});

test("les agrégats financiers détaillés réutilisent le filtre de revenus reconnus", () => {
  const revenueRoute = readFileSync(new URL("../app/api/vendor/revenue/route.js", import.meta.url), "utf8");
  const earningsQuery = readFileSync(new URL("../lib/queries/earnings.js", import.meta.url), "utf8");
  const seriesRoute = readFileSync(new URL("../app/api/vendor/earnings/series/route.js", import.meta.url), "utf8");
  const revenueFilters = revenueRoute.match(/\$\{recognizedRevenueFilter\}/g) || [];

  assert.equal(revenueFilters.length, 8, "les huit agrégats du résumé revenus doivent être filtrés");
  assert.match(earningsQuery, /RECOGNIZED_SCL_REVENUE_SQL/);
  assert.match(seriesRoute, /RECOGNIZED_SCL_REVENUE_SQL/);
});

test("le tableau vendeur distingue les commandes impayées des commandes reçues", () => {
  const dashboardPage = readFileSync(new URL("../app/vendor/dashboard/page.js", import.meta.url), "utf8");
  const analytics = readFileSync(new URL("../app/components/VendorAnalytics.js", import.meta.url), "utf8");

  assert.ok(dashboardPage.includes("pendingOrders={Number(cockpitData?.orders?.pending || 0)}"));
  assert.ok(analytics.includes('label: "En attente de paiement"'));
});
