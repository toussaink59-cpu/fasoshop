-- Migration 055 — numéro de pièce d'identité : colonnes "4 derniers caractères".
-- Le chiffrement lui-même est applicatif (AES-256-GCM, PII_ENCRYPTION_KEY) :
-- cette migration ne détruit ni ne modifie aucune valeur existante.
-- Elle ajoute les colonnes d'affichage et les remplit depuis les valeurs actuelles,
-- afin que l'affichage ne dépende plus du texte en clair.
-- Les valeurs historiques se chiffrent ensuite avec :
--   node scripts/encrypt-identity-numbers.mjs --dry-run   (puis sans --dry-run)

ALTER TABLE shop_verification_documents
  ADD COLUMN IF NOT EXISTS document_reference_last4 VARCHAR(4);

ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS id_document_number_last4 VARCHAR(4);

UPDATE shop_verification_documents
SET document_reference_last4 = RIGHT(document_reference, 4)
WHERE document_reference IS NOT NULL
  AND document_reference_last4 IS NULL
  AND document_reference NOT LIKE 'enc:v1:%';

UPDATE shops
SET id_document_number_last4 = RIGHT(id_document_number, 4)
WHERE id_document_number IS NOT NULL
  AND id_document_number_last4 IS NULL
  AND id_document_number NOT LIKE 'enc:v1:%';

-- Les colonnes chiffrées dépassent 100 caractères.
ALTER TABLE shop_verification_documents ALTER COLUMN document_reference TYPE TEXT;
ALTER TABLE shops ALTER COLUMN id_document_number TYPE TEXT;
