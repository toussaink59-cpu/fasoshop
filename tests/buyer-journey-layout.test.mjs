import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const pdp = read("../app/shop/[id]/ProductDetailClient.js");

test("fiche produit : prix avant le titre, suggestions, aucune promesse d'espèces", () => {
  assert.ok(pdp.indexOf("pdp-price-block") < pdp.indexOf("pdp-title-row"));
  assert.match(pdp, /Vous aimerez aussi/);
  assert.doesNotMatch(pdp, /Espèces/);
  assert.match(pdp, /startConversation\(productId, toast\)/);
});

test("compte acheteur : raccourcis commandes par statut", () => {
  assert.match(read("../app/account/AccountHub.js"), /\/orders\?status=shipped/);
  assert.match(read("../app/orders/OrdersClient.js"), /searchParams\.get\("status"\)/);
});
