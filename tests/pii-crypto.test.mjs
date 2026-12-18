import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { encryptPii, decryptPii, isEncryptedValue, lastFour } from "../lib/pii-crypto.mjs";

const KEY = "a".repeat(64);

function withEnv(overrides, run) {
  const previous = new Map();
  for (const key of Object.keys(overrides)) {
    previous.set(key, process.env[key]);
    if (overrides[key] === undefined || overrides[key] === null) delete process.env[key];
    else process.env[key] = String(overrides[key]);
  }
  try {
    return run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("chiffre puis déchiffre sans fuite en clair avec IV aléatoire", () => {
  withEnv({ PII_ENCRYPTION_KEY: KEY }, () => {
    const stored = encryptPii("B1234567");
    assert.ok(isEncryptedValue(stored));
    assert.ok(!stored.includes("B1234567"));
    assert.equal(decryptPii(stored), "B1234567");
    assert.notEqual(encryptPii("B1234567"), stored);
  });
});

test("accepte une clé base64 canonique de 32 octets", () => {
  const base64Key = Buffer.alloc(32, 0x42).toString("base64");
  withEnv({ PII_ENCRYPTION_KEY: base64Key }, () => {
    const stored = encryptPii("C7654321");
    assert.equal(decryptPii(stored), "C7654321");
  });
});

test("une valeur altérée ou mal formée est rejetée", () => {
  withEnv({ PII_ENCRYPTION_KEY: KEY }, () => {
    const stored = encryptPii("B1234567");
    const parts = stored.split(":");
    parts[4] = Buffer.from("x".repeat(8)).toString("base64url");
    assert.throws(() => decryptPii(parts.join(":")));
    assert.throws(() => decryptPii("enc:v1:not-an-iv:bad:bad"), (error) => error.code === "pii_ciphertext_invalid");
  });
});

test("valeur historique en clair tolérée à la lecture, 4 derniers caractères conservés", () => {
  assert.equal(decryptPii("ABC-9876"), "ABC-9876");
  assert.equal(lastFour("ABC-9876"), "9876");
  assert.equal(lastFour(""), null);
});

test("production Preview sans clé refuse d'écrire en clair", () => {
  withEnv({ PII_ENCRYPTION_KEY: undefined, NODE_ENV: "production", VERCEL_ENV: "preview" }, () => {
    assert.throws(() => encryptPii("B1234567"), (error) => error.code === "pii_key_missing");
  });
});

test("production sans VERCEL_ENV refuse également le stockage en clair", () => {
  withEnv({ PII_ENCRYPTION_KEY: undefined, NODE_ENV: "production", VERCEL_ENV: undefined }, () => {
    assert.throws(() => encryptPii("B1234567"), (error) => error.code === "pii_key_missing");
  });
});

test("clé invalide refusée sans décodage permissif", () => {
  withEnv({ PII_ENCRYPTION_KEY: "trop-court" }, () => {
    assert.throws(() => encryptPii("X"), (error) => error.code === "pii_key_invalid");
  });
  withEnv({ PII_ENCRYPTION_KEY: "!!!!".repeat(11) }, () => {
    assert.throws(() => encryptPii("X"), (error) => error.code === "pii_key_invalid");
  });
});

test("les routes ne relisent jamais les numéros complets pour les afficher", () => {
  const admin = fs.readFileSync("app/api/admin/shops/route.js", "utf8");
  const vendor = fs.readFileSync("app/api/vendor/shop/route.js", "utf8");
  const adminDocuments = fs.readFileSync("app/api/admin/shops/[id]/documents/route.js", "utf8");
  const vendorDocuments = fs.readFileSync("app/api/vendor/shop/documents/route.js", "utf8");

  for (const source of [admin, vendor, adminDocuments]) {
    assert.doesNotMatch(source, /RIGHT\(COALESCE\((\w+\.)?(document_reference|id_document_number)/);
  }
  const getHandler = vendorDocuments.slice(
    vendorDocuments.indexOf("export async function GET"),
    vendorDocuments.indexOf("export async function POST")
  );
  assert.match(getHandler, /document_reference_last4/);
  assert.doesNotMatch(getHandler, /RIGHT\(COALESCE\(d\.document_reference/);
});

test("le chiffrement précède l'upload Blob et l'échec DB déclenche le nettoyage", () => {
  const source = fs.readFileSync("app/api/vendor/shop/documents/route.js", "utf8");
  const encryptionIndex = source.indexOf("const encryptedDocumentNumber");
  const uploadIndex = source.indexOf("blob = await put");
  assert.ok(encryptionIndex >= 0 && uploadIndex > encryptionIndex);
  assert.match(source, /import \{ del, put \} from "@vercel\/blob"/);
  assert.match(source, /await del\(blob\.pathname, \{ storeId \}\)/);
});

test("le script de chiffrement protège la base cible et ne lit pas les PII en dry-run", () => {
  const source = fs.readFileSync("scripts/encrypt-identity-numbers.mjs", "utf8");
  assert.match(source, /PII_ENCRYPTION_EXPECTED_NEON_BRANCH_ID/);
  assert.match(source, /current_setting\('neon\.branch_id'/);
  assert.match(source, /SELECT COUNT\(\*\)/);
  assert.match(source, /--allow-production/);
  assert.ok(source.indexOf("if (dryRun || initialCount === 0) continue;") < source.indexOf("SELECT id, "));
});

test("annulation coursier : statut voided conservé, plus de DELETE", () => {
  for (const file of ["app/api/vendor/orders/[orderId]/route.js", "lib/queries/cancelExpiredOrders.js"]) {
    const source = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(source, /DELETE FROM courier_payouts/);
    assert.match(source, /status = 'voided'/);
  }
  const migration = fs.readFileSync("migrations/056_courier_payout_voided_status.sql", "utf8");
  assert.match(migration, /'due','paid','voided'/);
  assert.doesNotMatch(migration, /DELETE|DROP TABLE|TRUNCATE/);
});
