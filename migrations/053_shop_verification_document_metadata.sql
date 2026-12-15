-- Migration 053 — préserver les anciennes pièces et versionner les références récentes.
-- Les anciennes colonnes shops.id_document_* restent intactes.
ALTER TABLE shop_verification_documents
  ADD COLUMN IF NOT EXISTS document_subtype VARCHAR(40),
  ADD COLUMN IF NOT EXISTS document_reference VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_shop_verification_documents_identity_latest
  ON shop_verification_documents(shop_id, uploaded_at DESC)
  WHERE document_type = 'identity';
