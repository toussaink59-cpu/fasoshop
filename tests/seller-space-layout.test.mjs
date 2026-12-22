import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("tableau de bord vendeur : tâches à traiter avant le reste, recherche produits", () => {
  const s = read("../app/vendor/dashboard/page.js");
  assert.ok(s.indexOf("À TRAITER =") < s.indexOf("KYC ="));
  assert.match(s, /seller-shortcuts/);
  assert.match(s, /setProductQuery/);
});

test("produits admin : liste paginée, recherche et onglets de stock", () => {
  const s = read("../app/admin/products/page.js");
  assert.match(s, /visible\.map/);
  assert.match(s, /Afficher plus/);
  assert.match(s, /seller-tabs/);
});
