-- Migration 049 — annulation des commandes impayées après 24 heures.
-- Cette migration ne touche ni aux commandes payées, ni aux commandes déjà traitées.
-- Seules les commandes Mobile Money pending sont réalignées sur created_at + 24 h.
-- Les anciennes commandes COD restent hors de cette expiration.

UPDATE orders
SET expires_at = created_at AT TIME ZONE 'UTC' + INTERVAL '24 hours'
WHERE status = 'pending'
  AND payment_method = 'mobile_money'
  AND payment_status <> 'paid'
  AND (
    expires_at IS NULL
    OR expires_at < created_at AT TIME ZONE 'UTC' + INTERVAL '24 hours'
  );

CREATE TABLE IF NOT EXISTS order_payment_expiration_emails (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT,
  order_total NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until TIMESTAMPTZ,
  last_error TEXT,
  resend_message_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_order_payment_expiration_email_pending
  ON order_payment_expiration_emails(next_attempt_at, created_at, id)
  WHERE sent_at IS NULL;
