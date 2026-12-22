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

test("panier vide et boutique : cartes compactes, panier synchronisé", () => {
  const cart = read("../app/cart/CartClient.js");
  assert.match(cart, /fasoshop-cart-updated/);
  assert.match(cart, /shop-compact-grid/);
  assert.match(read("../app/boutique/[id]/ShopClient.js"), /<ProductCard [^>]*compact/);
  assert.match(read("../lib/queries/shopPublic.js"), /s\.id AS shop_id/);
});

test("cases à cocher : taille fixe", () => {
  assert.match(read("../app/globals.css"), /input\[type="checkbox"\]\{width:18px/);
});
