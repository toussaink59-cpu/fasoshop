-- =====================================================
-- Migration 042 — réconciliation périodique LigdiCash
--
-- Horodatage du dernier contrôle serveur pour limiter les
-- appels confirm() et rendre le polling progressif.
-- Le statut initiated/pending n'est jamais changé par cette migration.
-- =====================================================

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS provider_last_checked_at TIMESTAMPTZ;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS provider_reconciliation_paused_at TIMESTAMPTZ;

ALTER TABLE sponsorship_requests
  ADD COLUMN IF NOT EXISTS provider_last_checked_at TIMESTAMPTZ;

ALTER TABLE sponsorship_requests
  ADD COLUMN IF NOT EXISTS provider_reconciliation_paused_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_payments_ligdicash_pending_reconcile
  ON payments (provider_last_checked_at, created_at, id)
  WHERE provider = 'ligdicash'
    AND status = 'initiated'
    AND provider_token IS NOT NULL
    AND provider_reconciliation_paused_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sponsorship_ligdicash_pending_reconcile
  ON sponsorship_requests (provider_last_checked_at, requested_at, id)
  WHERE status = 'pending'
    AND payment_id IS NOT NULL
    AND provider_token IS NOT NULL
    AND provider_reconciliation_paused_at IS NULL;
