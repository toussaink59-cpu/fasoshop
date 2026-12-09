-- =====================================================
-- Migration 040 — paiement en ligne obligatoire
--
-- Les anciennes commandes COD sont conservées et restent
-- modifiables pour leur traitement historique.
--
-- IMPORTANT :
-- Une contrainte CHECK NOT VALID serait réévaluée lors de
-- toute mise à jour d'une ancienne ligne COD, même si
-- payment_method n'est pas modifié. On utilise donc un trigger
-- ciblé sur INSERT et UPDATE OF payment_method.
-- =====================================================

ALTER TABLE orders
  ALTER COLUMN payment_method SET DEFAULT 'mobile_money';

-- Nettoyage idempotent d'une éventuelle version précédente
-- de cette migration basée sur CHECK NOT VALID.
ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_payment_method_online_only;

CREATE OR REPLACE FUNCTION enforce_orders_online_payment_method()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.payment_method IS DISTINCT FROM 'mobile_money' THEN
    RAISE EXCEPTION
      'Le paiement en ligne Mobile Money est obligatoire pour toute nouvelle commande.'
      USING
        ERRCODE = '23514',
        CONSTRAINT = 'orders_payment_method_online_only';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_online_payment_method ON orders;

CREATE TRIGGER trg_orders_online_payment_method
  BEFORE INSERT OR UPDATE OF payment_method
  ON orders
  FOR EACH ROW
  EXECUTE FUNCTION enforce_orders_online_payment_method();
