-- Migration 050 — profils vendeurs et pièces privées
-- Prépare l'identification progressive des vendeurs et le stockage privé des pièces.
-- À appliquer uniquement après revue et plan de déploiement autorisé.

ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS id_document_path TEXT,
  ADD COLUMN IF NOT EXISTS seller_legal_type TEXT,
  ADD COLUMN IF NOT EXISTS seller_activity_status TEXT,
  ADD COLUMN IF NOT EXISTS business_legal_name TEXT,
  ADD COLUMN IF NOT EXISTS business_address TEXT,
  ADD COLUMN IF NOT EXISTS regulated_activity BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS seller_profile_declared_at TIMESTAMPTZ;

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS image_path TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'shops_seller_legal_type_check'
  ) THEN
    ALTER TABLE shops
      ADD CONSTRAINT shops_seller_legal_type_check
      CHECK (seller_legal_type IS NULL OR seller_legal_type IN ('individual', 'company'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'shops_seller_activity_status_check'
  ) THEN
    ALTER TABLE shops
      ADD CONSTRAINT shops_seller_activity_status_check
      CHECK (seller_activity_status IS NULL OR seller_activity_status IN ('non_professional', 'professional'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_shops_seller_profile_status
  ON shops(seller_activity_status, seller_legal_type);

CREATE INDEX IF NOT EXISTS idx_messages_private_image
  ON messages(conversation_id, id)
  WHERE image_path IS NOT NULL;
