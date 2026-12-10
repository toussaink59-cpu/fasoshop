-- Migration 048 — demandes de rétractation et de retour acheteur.
-- Migration additive : aucun remboursement ni transfert n'est déclenché.
CREATE TABLE IF NOT EXISTS order_return_requests (
  id BIGSERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  request_type VARCHAR(32) NOT NULL CHECK (request_type IN ('withdrawal', 'defect', 'non_conformity', 'other')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 1500),
  status VARCHAR(24) NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'accepted', 'rejected', 'closed')),
  handover_notified_at TIMESTAMPTZ NOT NULL,
  admin_notes TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_order_return_requests_one_active
  ON order_return_requests(order_id, shop_id)
  WHERE status IN ('submitted', 'under_review', 'accepted');
CREATE INDEX IF NOT EXISTS idx_order_return_requests_status_created
  ON order_return_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_return_requests_buyer_created
  ON order_return_requests(buyer_id, created_at DESC);

-- Les commandes historiques (y compris les anciennes commandes COD) doivent
-- conserver une date de notification de remise exploitable pour les droits acheteur.
WITH first_handover AS (
  SELECT DISTINCT ON (order_id, shop_id) order_id, shop_id, created_at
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
  AND l.handover_notified_at IS NULL;
