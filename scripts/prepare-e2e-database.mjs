import fs from "node:fs";
import postgres from "postgres";

// Préparation CI strictement limitée à la branche Neon dédiée aux tests.
// Ne jamais remplacer cet identifiant par celui de Production.
const EXPECTED_BRANCH_ID = "br-plain-dawn-ab04q0h1";
const LEGACY_MIGRATION_FILE = "041_email_verification.sql";
const MIGRATION_FILE = "043_email_verification.sql";
const LEGAL_MIGRATION_FILE = "047_legal_document_acceptances.sql";
const RETURN_MIGRATION_FILE = "048_order_return_requests.sql";
const EXPIRATION_EMAIL_MIGRATION_FILE = "049_order_payment_expiration_emails.sql";
const SHOP_PRIVACY_MIGRATION_FILE = "050_vendor_profiles_private_documents.sql";
const ORDER_CGV_MIGRATION_FILE = "051_order_cgv_acceptance.sql";
const PUBLIC_SELLER_INFO_MIGRATION_FILE = "052_public_seller_information_acknowledgement.sql";
const SHOP_DOCUMENT_METADATA_MIGRATION_FILE = "053_shop_verification_document_metadata.sql";
const SHOP_DOCUMENT_PDF_MIGRATION_FILE = "054_shop_verification_private_pdf.sql";
const BOOTSTRAP_MIGRATION_FILE = "000_bootstrap_missing_tables.sql";
const PAYOUT_MIGRATION_FILE = "039_server_authoritative_manual_payouts.sql";
const HANDOVER_MIGRATION_FILE = "045_handover_confirmation_window.sql";
const SHOP_CHANGE_MIGRATION_FILE = "046_shop_change_requests.sql";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL absent : préparation E2E annulée.");

const db = postgres(url, { max: 1, ssl: "require", connect_timeout: 15 });
try {
  const identity = await db.unsafe(
    "SELECT current_setting('neon.branch_id', true) AS branch_id"
  );
  if (identity[0]?.branch_id !== EXPECTED_BRANCH_ID) {
    throw new Error("Cible Neon refusée : la CI doit utiliser exclusivement la branche ci-tests.");
  }

  await db.unsafe(
    "CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT NOW())"
  );

  // La migration 039 dépend de payout_requests, créée par le bootstrap 000.
  // Certaines bases CI anciennes n'ont pas exécuté ce bootstrap initial.
  // On ne le lance qu'après vérification de l'identité ci-tests ci-dessus.
  await db.begin(async (tx) => {
    const payoutRequests = await tx.unsafe(
      "SELECT to_regclass('public.payout_requests') AS payout_requests_table"
    );
    if (!payoutRequests[0]?.payout_requests_table) {
      const bootstrapSql = fs.readFileSync(
        new URL("../migrations/" + BOOTSTRAP_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(bootstrapSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [BOOTSTRAP_MIGRATION_FILE]
      );
      console.log("[e2e-db] Bootstrap de base appliqué :", BOOTSTRAP_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Table payout_requests déjà présente.");
    }

    const verified = await tx.unsafe(
      "SELECT to_regclass('public.payout_requests') AS payout_requests_table"
    );
    if (!verified[0]?.payout_requests_table) {
      throw new Error("Table payout_requests absente après le bootstrap E2E.");
    }
  });

  await db.begin(async (tx) => {
    // Retire l’ancien nom 041 (collision avec la migration LigdiCash).
    await tx.unsafe("DELETE FROM schema_migrations WHERE filename = $1", [LEGACY_MIGRATION_FILE]);
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe("INSERT INTO schema_migrations (filename) VALUES ($1)", [MIGRATION_FILE]);
      console.log("[e2e-db] Migration e-mail appliquée :", MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration e-mail déjà enregistrée :", MIGRATION_FILE);
    }
  });

  // 045 doit précéder 048 : la table des retours utilise auto_release_at et
  // handover_notified_at. Les migrations sont idempotentes pour réparer aussi
  // les anciennes bases ci-tests où les objets existent sans journal fiable.
  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [HANDOVER_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + HANDOVER_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [HANDOVER_MIGRATION_FILE]
      );
      console.log("[e2e-db] Migration remise/72 h appliquée :", HANDOVER_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration remise/72 h déjà enregistrée :", HANDOVER_MIGRATION_FILE);
    }
  });

  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [SHOP_CHANGE_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + SHOP_CHANGE_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [SHOP_CHANGE_MIGRATION_FILE]
      );
      console.log("[e2e-db] Migration demandes de changement boutique appliquée :", SHOP_CHANGE_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration demandes de changement boutique déjà enregistrée :", SHOP_CHANGE_MIGRATION_FILE);
    }
  });

  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [LEGAL_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + LEGAL_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe("INSERT INTO schema_migrations (filename) VALUES ($1)", [LEGAL_MIGRATION_FILE]);
      console.log("[e2e-db] Migration légale appliquée :", LEGAL_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration légale déjà enregistrée :", LEGAL_MIGRATION_FILE);
    }
  });

  // Retraits pilotés par le serveur (colonne payout_request_id). Appliquée sur la
  // branche ci-tests uniquement (garde d'identité ci-dessus), seulement si la
  // colonne manque ; la migration est idempotente.
  await db.begin(async (tx) => {
    const column = await tx.unsafe(
      "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'shop_commission_ledger' AND column_name = 'payout_request_id'"
    );
    if (column.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + PAYOUT_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [PAYOUT_MIGRATION_FILE]
      );
      console.log("[e2e-db] Migration retraits appliquée :", PAYOUT_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Colonne payout_request_id déjà présente.");
    }
  });

  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [RETURN_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + RETURN_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe("INSERT INTO schema_migrations (filename) VALUES ($1)", [RETURN_MIGRATION_FILE]);
      console.log("[e2e-db] Migration retours appliquée :", RETURN_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration retours déjà enregistrée :", RETURN_MIGRATION_FILE);
    }
  });

  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [EXPIRATION_EMAIL_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + EXPIRATION_EMAIL_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe("INSERT INTO schema_migrations (filename) VALUES ($1)", [EXPIRATION_EMAIL_MIGRATION_FILE]);
      console.log("[e2e-db] Migration expiration commande appliquée :", EXPIRATION_EMAIL_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration expiration commande déjà enregistrée.");
    }
  });

  // Profils vendeurs et justificatifs privés : la garde d'identité ci-dessus
  // limite cette migration à la branche Neon CI dédiée, jamais à Production.
  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [SHOP_PRIVACY_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + SHOP_PRIVACY_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [SHOP_PRIVACY_MIGRATION_FILE]
      );
      console.log("[e2e-db] Migration profil vendeur / pièces privées appliquée :", SHOP_PRIVACY_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration profil vendeur / pièces privées déjà enregistrée.");
    }
  });

  // Preuve d'acceptation des CGV à la création de commande.
  // La garde d'identité de branche Neon CI a déjà été vérifiée ci-dessus.
  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [ORDER_CGV_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + ORDER_CGV_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [ORDER_CGV_MIGRATION_FILE]
      );
      console.log("[e2e-db] Migration acceptation CGV appliquée :", ORDER_CGV_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration acceptation CGV déjà enregistrée.");
    }
  });

  const orderCgvColumns = await db.unsafe(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name IN ('cgv_accepted_version', 'cgv_accepted_at', 'cgv_acceptance_method')"
  );
  if (orderCgvColumns.length !== 3) {
    throw new Error("Colonnes de preuve d'acceptation CGV absentes après préparation E2E.");
  }

  // Prise de connaissance de l'affichage des informations vendeur.
  // Cette migration reste limitée à la branche Neon CI par la garde d'identité
  // exécutée au début du script.
  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [PUBLIC_SELLER_INFO_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + PUBLIC_SELLER_INFO_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [PUBLIC_SELLER_INFO_MIGRATION_FILE]
      );
      console.log("[e2e-db] Migration prise de connaissance vendeur appliquée :", PUBLIC_SELLER_INFO_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration prise de connaissance vendeur déjà enregistrée.");
    }
  });

  const sellerAcknowledgementColumns = await db.unsafe(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'shops' AND column_name IN ('public_seller_information_acknowledged', 'public_seller_information_acknowledged_at')"
  );
  if (sellerAcknowledgementColumns.length !== 2) {
    throw new Error("Colonnes de prise de connaissance vendeur absentes après préparation E2E.");
  }

  // Références propres aux nouvelles pièces : ne pas écraser les colonnes
  // historiques shops.id_document_* qui servent à la transition.
  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [SHOP_DOCUMENT_METADATA_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + SHOP_DOCUMENT_METADATA_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [SHOP_DOCUMENT_METADATA_MIGRATION_FILE]
      );
      console.log("[e2e-db] Migration métadonnées pièces vendeurs appliquée :", SHOP_DOCUMENT_METADATA_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration métadonnées pièces vendeurs déjà enregistrée.");
    }
  });

  const documentMetadataColumns = await db.unsafe(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'shop_verification_documents' AND column_name IN ('document_subtype', 'document_reference')"
  );
  if (documentMetadataColumns.length !== 2) {
    throw new Error("Colonnes de métadonnées des justificatifs absentes après préparation E2E.");
  }

  // Autoriser les PDF dans le registre de justificatifs privés.
  await db.begin(async (tx) => {
    const applied = await tx.unsafe(
      "SELECT filename FROM schema_migrations WHERE filename = $1",
      [SHOP_DOCUMENT_PDF_MIGRATION_FILE]
    );
    if (applied.length === 0) {
      const migrationSql = fs.readFileSync(
        new URL("../migrations/" + SHOP_DOCUMENT_PDF_MIGRATION_FILE, import.meta.url),
        "utf8"
      );
      await tx.unsafe(migrationSql);
      await tx.unsafe(
        "INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING",
        [SHOP_DOCUMENT_PDF_MIGRATION_FILE]
      );
      console.log("[e2e-db] Migration PDF justificatifs privés appliquée :", SHOP_DOCUMENT_PDF_MIGRATION_FILE);
    } else {
      console.log("[e2e-db] Migration PDF justificatifs privés déjà enregistrée.");
    }
  });

  const privateDocumentsTable = await db.unsafe(
    "SELECT to_regclass('public.shop_verification_documents') AS documents_table"
  );
  if (!privateDocumentsTable[0]?.documents_table) {
    throw new Error("Table des justificatifs privés absente après préparation E2E.");
  }

  // 055 et 056 couvrent le chiffrement KYC et les reversements coursier.
  // 057 retire le faux statut vérifié attribué automatiquement par l'ancien flux
  // d'approbation. Ces migrations sont idempotentes et limitées à la branche CI.
  for (const file of [
    "055_identity_number_last4_encryption.sql",
    "056_courier_payout_voided_status.sql",
    "057_legacy_auto_verified_identity_recheck.sql",
  ]) {
    await db.begin(async (tx) => {
      const applied = await tx.unsafe("SELECT filename FROM schema_migrations WHERE filename = $1", [file]);
      if (applied.length === 0) {
        const migrationSql = fs.readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8");
        await tx.unsafe(migrationSql);
        await tx.unsafe("INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING", [file]);
        console.log("[e2e-db] Migration appliquée :", file);
      } else {
        console.log("[e2e-db] Migration déjà enregistrée :", file);
      }
    });
  }

  const handoverColumns = await db.unsafe(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'shop_commission_ledger' AND column_name IN ('handover_notified_at', 'auto_release_at', 'issue_reported_at')"
  );
  if (handoverColumns.length !== 3) {
    throw new Error("Colonnes de remise 72 h absentes après préparation E2E.");
  }

  const disputesTable = await db.unsafe(
    "SELECT to_regclass('public.order_disputes') AS disputes_table"
  );
  if (!disputesTable[0]?.disputes_table) {
    throw new Error("Table des litiges absente après préparation E2E.");
  }

  const shopChangeTable = await db.unsafe(
    "SELECT to_regclass('public.shop_change_requests') AS shop_change_table"
  );
  if (!shopChangeTable[0]?.shop_change_table) {
    throw new Error("Table des demandes de changement boutique absente après préparation E2E.");
  }

  const expirationEmailTable = await db.unsafe(
    "SELECT to_regclass('public.order_payment_expiration_emails') AS outbox_table"
  );
  if (!expirationEmailTable[0]?.outbox_table) {
    throw new Error("Outbox d'e-mails d'expiration absente après préparation E2E.");
  }

  const returnTable = await db.unsafe(
    "SELECT to_regclass('public.order_return_requests') AS return_table"
  );
  if (!returnTable[0]?.return_table) {
    throw new Error("Table des demandes de retour absente après préparation E2E.");
  }

  const legalTable = await db.unsafe(
    "SELECT to_regclass('public.legal_document_acceptances') AS acceptance_table"
  );
  if (!legalTable[0]?.acceptance_table) {
    throw new Error("Table des acceptations légales absente après préparation E2E.");
  }
  const table = await db.unsafe(
    "SELECT to_regclass('public.email_verification_tokens') AS token_table"
  );
  const column = await db.unsafe(
    "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'email_verified_at'"
  );
  if (!table[0]?.token_table || column.length === 0) {
    throw new Error("Schéma e-mail incomplet après préparation E2E.");
  }
  console.log("[e2e-db] Schéma de vérification e-mail contrôlé.");
} finally {
  await db.end();
}
