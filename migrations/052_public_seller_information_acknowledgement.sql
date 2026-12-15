-- Migration 052 — acknowledgement of public seller information.
-- Additive : no existing vendor data or orders are modified.
ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS public_seller_information_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS public_seller_information_acknowledged_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'shops_public_seller_information_acknowledgement_check'
  ) THEN
    ALTER TABLE shops
      ADD CONSTRAINT shops_public_seller_information_acknowledgement_check
      CHECK (
        (public_seller_information_acknowledged = FALSE AND public_seller_information_acknowledged_at IS NULL)
        OR
        (public_seller_information_acknowledged = TRUE AND public_seller_information_acknowledged_at IS NOT NULL)
      );
  END IF;
END $$;
