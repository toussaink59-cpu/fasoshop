import test from "node:test";
import assert from "node:assert/strict";
import {
  getRequiredLegalDocuments,
  hasRequiredLegalAcceptances,
} from "../lib/legal/documents.mjs";

test("un acheteur accepte les CGU, CGV et la politique de confidentialité", () => {
  const documents = getRequiredLegalDocuments("buyer");
  assert.deepEqual(documents.map((item) => item.key), ["cgu", "cgv", "privacy_policy"]);
  assert.equal(hasRequiredLegalAcceptances("buyer", documents), true);
});

test("un vendeur accepte aussi les conditions financières vendeur", () => {
  const documents = getRequiredLegalDocuments("vendor");
  assert.deepEqual(documents.map((item) => item.key), [
    "cgu", "cgv", "privacy_policy", "seller_financial_terms",
  ]);
  assert.equal(hasRequiredLegalAcceptances("vendor", documents), true);
});

test("refuse une version obsolète, un document manquant ou un doublon", () => {
  const buyer = getRequiredLegalDocuments("buyer");
  assert.equal(hasRequiredLegalAcceptances("buyer", buyer.slice(0, 2)), false);
  assert.equal(hasRequiredLegalAcceptances("buyer", buyer.map((item, i) =>
    i === 0 ? { ...item, version: "0.1" } : item
  )), false);
  assert.equal(hasRequiredLegalAcceptances("buyer", [...buyer, buyer[0]]), false);
  assert.equal(hasRequiredLegalAcceptances("buyer", null), false);
});
