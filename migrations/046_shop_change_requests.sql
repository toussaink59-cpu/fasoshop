-- Migration 046 — demandes de modification des informations sensibles de boutique
-- Les changements de ville et de destination Mobile Money exigent une approbation admin.

CREATE TABLE IF NOT EXISTS shop_change_requests (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  vendor_id INTEGER NOT NULL REFERENCES users(id),
  change_type TEXT NOT NULL CHECK (change_type IN ('city', 'mobile_money')),
  old_value JSONB NOT NULL,
  new_value JSONB NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_shop_change_requests_one_pending
  ON shop_change_requests(shop_id, change_type)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_shop_change_requests_status_created
  ON shop_change_requests(status, created_at DESC);
