-- Migration 054 — accepter les PDF dans les justificatifs vendeurs privés.
ALTER TABLE shop_verification_documents
  DROP CONSTRAINT IF EXISTS shop_verification_documents_content_type_check;

ALTER TABLE shop_verification_documents
  ADD CONSTRAINT shop_verification_documents_content_type_check
  CHECK (content_type IN ('image/jpeg','image/png','image/webp','application/pdf'));
