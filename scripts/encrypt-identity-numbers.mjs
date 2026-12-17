// Chiffre les numéros de pièce d'identité historiques encore en clair.
// Usage :
//   PII_ENCRYPTION_EXPECTED_NEON_BRANCH_ID=<branch-id> node scripts/encrypt-identity-numbers.mjs --dry-run
//   PII_ENCRYPTION_EXPECTED_NEON_BRANCH_ID=<branch-id> node scripts/encrypt-identity-numbers.mjs
// Production : ajouter --allow-production --confirm-production=<production-branch-id> après autorisation explicite.
// Prérequis : migration 055 appliquée, DATABASE_URL, PII_ENCRYPTION_KEY et branche Neon attendue.
// Le dry-run ne lit aucun numéro : il exécute uniquement des COUNT(*).
import postgres from "postgres";
import { encryptPii, decryptPii, lastFour, piiEncryptionAvailable } from "../lib/pii-crypto.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const EXPECTED_BRANCH_ENV = "PII_ENCRYPTION_EXPECTED_NEON_BRANCH_ID";
const KNOWN_PRODUCTION_BRANCH_ID = "br-mute-morning-abheyfnv";
const BATCH_SIZE = 100;

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL absent.");
const expectedBranchId = String(process.env[EXPECTED_BRANCH_ENV] || "").trim();
if (!expectedBranchId) {
  throw new Error(EXPECTED_BRANCH_ENV + " doit identifier explicitement la branche Neon attendue.");
}
if (!dryRun && !piiEncryptionAvailable()) {
  throw new Error("PII_ENCRYPTION_KEY absente ou invalide.");
}

const db = postgres(process.env.DATABASE_URL, { max: 1, ssl: "require", connect_timeout: 15 });
const targets = [
  { table: "shop_verification_documents", column: "document_reference", last4: "document_reference_last4" },
  { table: "shops", column: "id_document_number", last4: "id_document_number_last4" },
];

try {
  const identityRows = await db.unsafe(
    "SELECT current_setting('neon.branch_id', true) AS branch_id"
  );
  const actualBranchId = identityRows[0]?.branch_id;
  if (!actualBranchId) {
    throw new Error("Identité de branche Neon indisponible : opération refusée.");
  }
  if (actualBranchId !== expectedBranchId) {
    throw new Error("Branche Neon inattendue : opération refusée.");
  }

  const isKnownProduction = actualBranchId === KNOWN_PRODUCTION_BRANCH_ID;
  const productionConfirmed =
    args.includes("--allow-production") &&
    args.includes("--confirm-production=" + KNOWN_PRODUCTION_BRANCH_ID);
  if (!dryRun && isKnownProduction && !productionConfirmed) {
    throw new Error("Branche Production détectée : ajouter les deux confirmations explicites après autorisation.");
  }
  if (!isKnownProduction && args.includes("--allow-production")) {
    throw new Error("--allow-production est réservé à la branche Production connue.");
  }

  for (const target of targets) {
    const { table, column, last4 } = target;
    const [relation] = await db.unsafe(
      "SELECT to_regclass($1) AS relation",
      ["public." + table]
    );
    if (!relation?.relation) throw new Error("Table absente après migration 055 : " + table);

    const columns = await db.unsafe(
      "SELECT column_name FROM information_schema.columns " +
      "WHERE table_schema = 'public' AND table_name = $1 AND column_name IN ($2, $3)",
      [table, column, last4]
    );
    if (columns.length !== 2) {
      throw new Error("Colonnes attendues absentes après migration 055 : " + table);
    }

    const countRows = await db.unsafe(
      "SELECT COUNT(*)::bigint AS count FROM " + table +
      " WHERE " + column + " IS NOT NULL AND " + column + " <> '' AND " + column + " NOT LIKE 'enc:v1:%'"
    );
    const initialCount = Number(countRows[0]?.count || 0);
    console.log("[encrypt] " + table + "." + column + " : " + initialCount + " valeur(s) en clair");

    if (dryRun || initialCount === 0) continue;

    let cursor = 0;
    let processed = 0;
    while (true) {
      const rows = await db.unsafe(
        "SELECT id, " + column + " AS value FROM " + table +
        " WHERE id > $1 AND " + column + " IS NOT NULL AND " + column + " <> '' AND " +
        column + " NOT LIKE 'enc:v1:%' ORDER BY id ASC LIMIT $2",
        [cursor, BATCH_SIZE]
      );
      if (rows.length === 0) break;

      await db.begin(async (tx) => {
        for (const row of rows) {
          const plain = String(row.value);
          const encrypted = encryptPii(plain);
          if (decryptPii(encrypted) !== plain) {
            throw new Error("Contrôle de relecture échoué : lot annulé.");
          }
          const updated = await tx.unsafe(
            "UPDATE " + table + " SET " + column + " = $1, " + last4 +
            " = COALESCE(" + last4 + ", $2) WHERE id = $3 AND " + column + " = $4 RETURNING id",
            [encrypted, lastFour(plain), row.id, plain]
          );
          if (updated.length === 1) processed += 1;
        }
      });

      cursor = rows[rows.length - 1].id;
      console.log("[encrypt] " + table + "." + column + " : " + processed + "/" + initialCount + " traitées");
    }

    const remainingRows = await db.unsafe(
      "SELECT COUNT(*)::bigint AS count FROM " + table +
      " WHERE " + column + " IS NOT NULL AND " + column + " <> '' AND " + column + " NOT LIKE 'enc:v1:%'"
    );
    const remaining = Number(remainingRows[0]?.count || 0);
    if (remaining !== 0) {
      throw new Error("Il reste " + remaining + " valeur(s) en clair dans " + table + "." + column + ".");
    }
    console.log("[encrypt] Vérification terminée : aucune valeur en clair restante dans " + table + "." + column);
  }
} finally {
  await db.end();
}
