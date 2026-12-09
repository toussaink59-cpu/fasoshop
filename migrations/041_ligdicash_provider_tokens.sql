-- =====================================================
-- Migration 041 — tokens de confirmation LigdiCash
--
-- Les callbacks LigdiCash ne sont pas signés : chaque événement
-- doit être revalidé avec le token opaque retourné à la création.
-- Le token est conservé séparément du payload callback.
--
-- Réconcilie aussi les champs de demande de sponsoring utilisés
-- par les routes, afin que le schéma soit explicite et reproductible.
-- =====================================================

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS provider_token TEXT;

ALTER TABLE sponsorship_requests
  ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 30;

ALTER TABLE sponsorship_requests
  ADD COLUMN IF NOT EXISTS price_fcfa INTEGER NOT NULL DEFAULT 2000;

ALTER TABLE sponsorship_requests
  ADD COLUMN IF NOT EXISTS payment_id TEXT;

ALTER TABLE sponsorship_requests
  ADD COLUMN IF NOT EXISTS provider_token TEXT;

CREATE INDEX IF NOT EXISTS idx_sponsorship_requests_payment_id
  ON sponsorship_requests(payment_id)
  WHERE payment_id IS NOT NULL;
