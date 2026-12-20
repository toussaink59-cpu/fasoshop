import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("la page produit renvoie un vrai 404 (pas de soft 404)", () => {
  const src = read("app/shop/[id]/page.js");
  assert.match(src, /if \(!product\) notFound\(\);/);
  assert.match(src, /alternates: \{ canonical: `\/shop\/\$\{id\}` \}/);
});

test("la panne DB ne se transforme pas en page vide", () => {
  assert.match(read("lib/queries/productDetail.js"), /throw err;/);
});

test("le sitemap contient les pages statiques et survit à une panne DB", () => {
  const src = read("app/sitemap.js");
  for (const p of ["/a-propos", "/faq", "/comment-ca-marche", "/devenir-vendeur"]) {
    assert.ok(src.includes(`"${p}"`), `sitemap sans ${p}`);
  }
  assert.match(src, /try \{[\s\S]*catch/);
  assert.doesNotMatch(src, /\/(cart|account|admin|vendor|api)/);
});

test("les pages publiques ont un titre et une description", () => {
  for (const d of ["comment-ca-marche", "mentions-legales", "cgu", "cgv", "confidentialite", "politique-confidentialite", "conditions-financieres-vendeur", "login", "register"]) {
    assert.ok(existsSync(new URL(`../app/${d}/layout.js`, import.meta.url)), `layout manquant: ${d}`);
    assert.match(read(`app/${d}/layout.js`), /title:/);
    assert.match(read(`app/${d}/layout.js`), /description:/);
  }
  for (const f of ["app/faq/page.js", "app/devenir-vendeur/page.js", "app/a-propos/page.js"]) {
    assert.match(read(f), /alternates:/);
  }
});

test("une image de partage 1200x630 est fournie", () => {
  const src = read("app/opengraph-image.js");
  assert.match(src, /width: 1200, height: 630/);
  assert.match(read("app/layout.js"), /summary_large_image/);
});
