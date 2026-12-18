-- Migration 051 — preuve d'acceptation des CGV au checkout.
-- Additive : les commandes historiques restent sans acceptation enregistrée.
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS cgv_accepted_version VARCHAR(20),
  ADD COLUMN IF NOT EXISTS cgv_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cgv_acceptance_method VARCHAR(40);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_cgv_acceptance_complete_check'
  ) THEN
    ALTER TABLE orders
      ADD CONSTRAINT orders_cgv_acceptance_complete_check
      CHECK (
        (cgv_accepted_version IS NULL AND cgv_accepted_at IS NULL AND cgv_acceptance_method IS NULL)
        OR
        (cgv_accepted_version IS NOT NULL AND cgv_accepted_at IS NOT NULL
          AND cgv_acceptance_method = 'checkout_checkbox')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_cgv_acceptance_version
  ON orders(cgv_accepted_version, cgv_accepted_at)
  WHERE cgv_accepted_version IS NOT NULL;
