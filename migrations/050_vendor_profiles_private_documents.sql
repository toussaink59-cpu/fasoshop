-- Migration 050 — profils professionnels vendeurs et pièces privées
-- Additive : aucune donnée existante n'est supprimée ni remplacée.
-- Ne pas appliquer en production avant revue de la PR et feu vert explicite.

ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS legal_entity_type VARCHAR(24),
  ADD COLUMN IF NOT EXISTS activity_nature VARCHAR(24),
  ADD COLUMN IF NOT EXISTS activity_description TEXT,
  ADD COLUMN IF NOT EXISTS business_name VARCHAR(200),
  ADD COLUMN IF NOT EXISTS business_address TEXT,
  ADD COLUMN IF NOT EXISTS is_regulated_activity BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS regulated_activity_details TEXT,
  ADD COLUMN IF NOT EXISTS rccm_number VARCHAR(100),
  ADD COLUMN IF NOT EXISTS ifu_number VARCHAR(100),
  ADD COLUMN IF NOT EXISTS professional_authorization_type VARCHAR(120),
  ADD COLUMN IF NOT EXISTS professional_authorization_number VARCHAR(120),
  ADD COLUMN IF NOT EXISTS professional_authorization_expires_at DATE,
  ADD COLUMN IF NOT EXISTS identity_verification_status VARCHAR(24) NOT NULL DEFAULT 'not_started',
  ADD COLUMN IF NOT EXISTS identity_profile_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS identity_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS identity_reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS identity_review_note TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shops_legal_entity_type_check') THEN
    ALTER TABLE shops ADD CONSTRAINT shops_legal_entity_type_check
      CHECK (legal_entity_type IS NULL OR legal_entity_type IN ('individual', 'company'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shops_activity_nature_check') THEN
    ALTER TABLE shops ADD CONSTRAINT shops_activity_nature_check
      CHECK (activity_nature IS NULL OR activity_nature IN ('non_professional', 'professional', 'to_review'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shops_identity_verification_status_check') THEN
    ALTER TABLE shops ADD CONSTRAINT shops_identity_verification_status_check
      CHECK (identity_verification_status IN ('not_started', 'pending', 'needs_information', 'verified', 'restricted', 'rejected', 'legacy_review'));
  END IF;
END $$;

-- Les justificatifs sont stockés hors de PostgreSQL, dans un Blob privé.
-- Seul le pathname opaque est conservé ici : aucune URL publique ni data URL.
CREATE TABLE IF NOT EXISTS shop_verification_documents (
  id BIGSERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  document_type VARCHAR(40) NOT NULL
    CHECK (document_type IN ('identity', 'business_registration', 'tax_registration', 'activity_authorization', 'other')),
  storage_path TEXT NOT NULL UNIQUE,
  content_type VARCHAR(80) NOT NULL
    CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 12 AND 5242880),
  original_filename VARCHAR(180),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'superseded')),
  uploaded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_shop_verification_documents_shop_type_date
  ON shop_verification_documents(shop_id, document_type, uploaded_at DESC);
CREATE INDEX IF NOT EXISTS idx_shop_verification_documents_shop_status
  ON shop_verification_documents(shop_id, status);

-- Les boutiques déjà existantes avec une pièce historique doivent être
-- examinées dans le nouveau workflow sans supprimer leur document.
UPDATE shops
SET identity_verification_status = CASE
  WHEN id_document_url IS NOT NULL THEN 'legacy_review'
  ELSE 'not_started'
END
WHERE identity_verification_status = 'not_started';

-- Les anciens identifiants et data URLs restent présents pour compatibilité.
-- Les nouvelles soumissions utilisent shop_verification_documents et le Blob privé.
