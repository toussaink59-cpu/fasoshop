import postgres from "postgres";

// Garde-fou : la CI ne doit jamais appliquer de migration à Production.
// Cet identifiant correspond exclusivement à la branche Neon "ci-tests".
const EXPECTED_BRANCH_ID = "br-plain-dawn-ab04q0h1";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL absent : migration E2E annulée.");

const db = postgres(url, { max: 1, ssl: "require", connect_timeout: 15 });
try {
  const rows = await db.unsafe("SELECT current_setting('neon.branch_id', true) AS branch_id");
  if (rows[0]?.branch_id !== EXPECTED_BRANCH_ID) {
    throw new Error("Cible Neon refusée : la CI doit utiliser exclusivement la branche ci-tests.");
  }
  console.log("[e2e-db] Branche Neon ci-tests vérifiée. Migration autorisée pour cet environnement de test uniquement.");
} finally {
  await db.end();
}
