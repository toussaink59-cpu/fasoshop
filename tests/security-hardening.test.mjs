import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { csvCell } from "../lib/csv.mjs";
import { publicAccount } from "../lib/publicAccount.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("CSV : les formules sont neutralisées, les nombres négatifs intacts", () => {
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell('=HYPERLINK("x";"y")'), `"'=HYPERLINK(""x"";""y"")"`);
  assert.equal(csvCell(-500), "-500");
  assert.equal(csvCell("Boutique A"), "Boutique A");
});

test("le compte renvoyé au navigateur ne contient aucun secret", () => {
  const out = publicAccount({ id: 1, email: "a@b.c", password_hash: "x", token_version: 3 });
  assert.deepEqual(out, { id: 1, email: "a@b.c" });
  const route = read("app/api/account/route.js");
  assert.doesNotMatch(route, /json\(\{ user: (updated|dbUser)\b/);
});

test("connexion Google : un compte jamais vérifié perd son ancien mot de passe", () => {
  const src = read("app/api/auth/google/callback/route.js");
  assert.match(src, /email_verified_at === null[\s\S]*password_hash = \$\{unusable\}[\s\S]*token_version/);
});

test("actions sensibles limitées en débit et protégées contre le CSRF", () => {
  for (const p of ["app/api/account/route.js", "app/api/account/password/route.js", "app/api/products/[id]/reviews/route.js"]) {
    assert.match(read(p), /sameOrigin\(request\)/, p);
    assert.match(read(p), /rateLimit\(/, p);
  }
  assert.match(read("app/api/orders/[id]/confirm-receipt/route.js"), /rateLimit\(/);
  assert.match(read("app/api/auth/login/route.js"), /login:email-hour/);
});

test("commandes : verrou ordonné et plafond de commandes non payées", () => {
  const src = read("app/api/orders/route.js");
  assert.ok(src.indexOf("ORDER BY id FOR UPDATE") < src.indexOf("INSERT INTO orders"));
  assert.match(src, /pending >= maxPending/);
});

test("e-mails : les saisies utilisateur sont échappées", () => {
  const all = read("lib/email.js") + read("lib/email/orders.js");
  for (const raw of [/<strong>\$\{shopName\}/, /\$\{deliveryAddress\}\s*<\/p>/, /\$\{i\.name\}/, /\$\{it\.name\}/, /\$\{reason \|\|/]) {
    assert.doesNotMatch(all, raw);
  }
});
