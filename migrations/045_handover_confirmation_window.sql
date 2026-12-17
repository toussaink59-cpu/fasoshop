-- Migration 045 — remise vendeur, fenêtre de 72 h et signalements acheteur
-- Le délai commence à l'horodatage de la notification in-app de remise.
-- Cette migration ne déclenche aucun transfert Mobile Money automatique.

ALTER TABLE shop_commission_ledger
  ADD COLUMN IF NOT EXISTS handover_notified_at TIMESTAMPTZ;

ALTER TABLE shop_commission_ledger
  ADD COLUMN IF NOT EXISTS auto_release_at TIMESTAMPTZ;

ALTER TABLE shop_commission_ledger
  ADD COLUMN IF NOT EXISTS issue_reported_at TIMESTAMPTZ;

ALTER TABLE orders
  ALTER COLUMN fulfilled_by SET DEFAULT 'vendor';

-- Reconstituer l'échéance des remises historiques déjà notifiées.
WITH first_handover AS (
  SELECT DISTINCT ON (order_id, shop_id)
         order_id, shop_id, created_at
  FROM order_status_history
  WHERE to_status = 'shipped'
  ORDER BY order_id, shop_id, created_at ASC
)
UPDATE shop_commission_ledger l
SET handover_notified_at = COALESCE(l.handover_notified_at, h.created_at),
    auto_release_at = COALESCE(l.auto_release_at, h.created_at + INTERVAL '72 hours')
FROM first_handover h
WHERE l.order_id = h.order_id
  AND l.shop_id = h.shop_id
  AND l.delivery_status IN ('shipped', 'delivered')
  AND l.payout_status = 'held'
  AND l.auto_release_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_ledger_auto_release_due
  ON shop_commission_ledger(auto_release_at)
  WHERE payout_status = 'held' AND auto_release_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS order_disputes (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'under_review', 'refund_pending', 'resolved')),
  admin_notes TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_order_disputes_one_active
  ON order_disputes(order_id, shop_id)
  WHERE status IN ('open', 'under_review', 'refund_pending');

CREATE INDEX IF NOT EXISTS idx_order_disputes_status_created
  ON order_disputes(status, created_at DESC);
