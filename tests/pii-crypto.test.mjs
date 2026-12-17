import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { encryptPii, decryptPii, isEncryptedValue, lastFour } from "../lib/pii-crypto.mjs";

const KEY = "a".repeat(64);

test("chiffre puis déchiffre sans fuite en clair", () => {
  process.env.PII_ENCRYPTION_KEY = KEY;
  const stored = encryptPii("B1234567");
  assert.ok(isEncryptedValue(stored));
  assert.ok(!stored.includes("B1234567"));
  assert.equal(decryptPii(stored), "B1234567");
  assert.notEqual(encryptPii("B1234567"), stored, "IV aléatoire");
});

test("une valeur altérée est rejetée (GCM)", () => {
  process.env.PII_ENCRYPTION_KEY = KEY;
  const stored = encryptPii("B1234567");
  const parts = stored.split(":");
  parts[4] = Buffer.from("x".repeat(8)).toString("base64url");
  assert.throws(() => decryptPii(parts.join(":")));
});

test("valeur historique en clair tolérée à la lecture, 4 derniers caractères", () => {
  assert.equal(decryptPii("ABC-9876"), "ABC-9876");
  assert.equal(lastFour("ABC-9876"), "9876");
  assert.equal(lastFour(""), null);
});

test("clé invalide refusée ; production sans clé refuse d'écrire", () => {
  process.env.PII_ENCRYPTION_KEY = "trop-court";
  assert.throws(() => encryptPii("X"), /32 octets/);
  delete process.env.PII_ENCRYPTION_KEY;
  const prev = [process.env.NODE_ENV, process.env.VERCEL_ENV];
  process.env.NODE_ENV = "production"; process.env.VERCEL_ENV = "production";
  assert.throws(() => encryptPii("X"), /non configuré/);
  [process.env.NODE_ENV, process.env.VERCEL_ENV] = prev;
});

test("les routes n'écrivent plus le numéro en clair ni ne le relisent", () => {
  const upload = fs.readFileSync("app/api/vendor/shop/documents/route.js", "utf8");
  assert.match(upload, /encryptPii\(documentNumber\)/);
  assert.match(upload, /document_reference_last4/);
  for (const f of ["app/api/admin/shops/route.js", "app/api/vendor/shop/route.js", "app/api/admin/shops/[id]/documents/route.js"]) {
    const src = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(src, /RIGHT\(COALESCE\((\w+\.)?(document_reference|id_document_number)/, f);
  }
});

test("annulation coursier : statut voided conservé, plus de DELETE", () => {
  for (const f of ["app/api/vendor/orders/[orderId]/route.js", "lib/queries/cancelExpiredOrders.js"]) {
    const src = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(src, /DELETE FROM courier_payouts/, f);
    assert.match(src, /status = 'voided'/, f);
  }
  const mig = fs.readFileSync("migrations/056_courier_payout_voided_status.sql", "utf8");
  assert.match(mig, /'due','paid','voided'/);
  assert.doesNotMatch(mig, /DELETE|DROP TABLE|TRUNCATE/);
});
