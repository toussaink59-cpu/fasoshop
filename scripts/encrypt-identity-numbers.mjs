// Chiffre les numéros de pièce d'identité historiques encore en clair.
// Usage : node scripts/encrypt-identity-numbers.mjs --dry-run   (compte seulement)
//         node scripts/encrypt-identity-numbers.mjs             (chiffre)
// Prérequis : migration 055 appliquée, PII_ENCRYPTION_KEY et DATABASE_URL définies.
// Idempotent : les valeurs déjà chiffrées ("enc:v1:") sont ignorées. Ne journalise
// jamais de numéro ; n'affiche que des compteurs. À lancer d'abord sur une branche de test.
import postgres from "postgres";
import { encryptPii, decryptPii, lastFour, piiEncryptionAvailable } from "../lib/pii-crypto.mjs";

const dryRun = process.argv.includes("--dry-run");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL absent.");
if (!dryRun && !piiEncryptionAvailable()) throw new Error("PII_ENCRYPTION_KEY absente ou invalide.");

const db = postgres(process.env.DATABASE_URL, { max: 1, ssl: "require" });
const targets = [
  { table: "shop_verification_documents", column: "document_reference", last4: "document_reference_last4" },
  { table: "shops", column: "id_document_number", last4: "id_document_number_last4" },
];
try {
  for (const { table, column, last4 } of targets) {
    const rows = await db.unsafe(
      `SELECT id, ${column} AS value FROM ${table} WHERE ${column} IS NOT NULL AND ${column} <> '' AND ${column} NOT LIKE 'enc:v1:%'`
    );
    console.log(`[encrypt] ${table}.${column} : ${rows.length} valeur(s) en clair`);
    if (dryRun) continue;
    await db.begin(async (tx) => {
      for (const row of rows) {
        const encrypted = encryptPii(row.value);
        if (decryptPii(encrypted) !== row.value) throw new Error("Contrôle de relecture échoué : abandon.");
        await tx.unsafe(`UPDATE ${table} SET ${column} = $1, ${last4} = COALESCE(${last4}, $2) WHERE id = $3`, [encrypted, lastFour(row.value), row.id]);
      }
    });
    console.log(`[encrypt] ${table}.${column} : ${rows.length} valeur(s) chiffrée(s)`);
  }
} finally {
  await db.end();
}
