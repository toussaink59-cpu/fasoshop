-- =====================================================
-- Migration 040 — paiement en ligne obligatoire
--
-- Les anciens ordres COD sont conservés pour l'historique.
-- NOT VALID évite de réécrire/valider les anciennes lignes,
-- mais PostgreSQL applique la contrainte à toute nouvelle
-- insertion ou mise à jour de payment_method.
-- =====================================================

ALTER TABLE orders
  ALTER COLUMN payment_method SET DEFAULT 'mobile_money';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_payment_method_online_only'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE orders
      ADD CONSTRAINT orders_payment_method_online_only
      CHECK (payment_method = 'mobile_money')
      NOT VALID;
  END IF;
END
$$;
