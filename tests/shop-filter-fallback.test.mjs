import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shop = readFileSync(new URL("../app/shop/ShopClient.js", import.meta.url), "utf8");
const header = readFileSync(new URL("../app/components/SiteHeader.js", import.meta.url), "utf8");

test("le catalogue garde la liste serveur si /api/products échoue", () => {
  assert.match(shop, /if \(!r\.ok\) throw new Error/);
  assert.match(shop, /\.catch\(\(\) => \{[\s\S]*initialProductsRef\.current/);
});

test("le nouvel en-tête est celui par défaut sur toutes les pages", () => {
  assert.match(header, /homeLayout=true/);
});
