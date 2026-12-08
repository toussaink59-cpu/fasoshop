-- =====================================================
-- Migration 042 — réconciliation périodique LigdiCash
--
-- Horodatage du dernier contrôle serveur pour limiter les
-- appels confirm() et rendre le polling progressif.
-- Le statut initiated/pending n'est jamais changé par cette migration.
-- =====================================================

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS provider_last_checked_at TIMESTAMPTZ;

ALTER TABLE sponsorship_requests
  ADD COLUMN IF NOT EXISTS provider_last_checked_at TIMESTAMPTZ;
