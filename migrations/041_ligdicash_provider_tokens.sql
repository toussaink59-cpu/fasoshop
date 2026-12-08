-- =====================================================
-- Migration 041 — stocker les tokens de transaction LigdiCash
--
-- LigdiCash exige de conserver le token renvoyé à la création
-- pour vérifier côté serveur les callbacks non signés.
-- Les tokens sont conservés séparément des payloads callback.
-- =====================================================

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS provider_token TEXT;

ALTER TABLE sponsorship_requests
  ADD COLUMN IF NOT EXISTS provider_token TEXT;
