import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync("app/globals.css", "utf8");

test("les titres ne forcent plus leur couleur par-dessus un style en ligne", () => {
  assert.doesNotMatch(css, /h1, h2, h3, h4 \{[^}]*color: #0d1220 !important/);
  assert.ok(css.includes('h1:where(:not([style*="color"]))'));
});

test("bandeau vendeur lisible, 404 de marque, h1 présents, panier moyen arrondi", () => {
  assert.match(css, /\.trust-strip--seller \.trust-item \{ color: #fff !important/);
  assert.match(fs.readFileSync("app/devenir-vendeur/page.js", "utf8"), /trust-strip trust-strip--seller/);
  assert.ok(fs.existsSync("app/not-found.js"));
  assert.match(fs.readFileSync("app/not-found.js", "utf8"), /Page introuvable/);
  assert.match(fs.readFileSync("app/page.js", "utf8"), /<h1 className="sr-only">/);
  assert.match(fs.readFileSync("app/vendor/account/page.js", "utf8"), /<h1 className="sr-only">/);
  assert.match(fs.readFileSync("app/api/admin/dashboard/route.js", "utf8"), /ROUND\(AVG\(total\)\)/);
});
