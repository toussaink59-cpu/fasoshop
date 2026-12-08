-- =====================================================
-- Migration 040 — paiement en ligne obligatoire
--
-- Les nouvelles commandes doivent être payées par Mobile Money.
-- Les commandes COD historiques sont conservées sans conversion.
-- Le changement ne déclenche aucun paiement ni remboursement.
-- =====================================================

ALTER TABLE orders
  ALTER COLUMN payment_method SET DEFAULT 'mobile_money';

CREATE OR REPLACE FUNCTION public.enforce_online_only_new_orders()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.payment_method IS DISTINCT FROM 'mobile_money' THEN
    RAISE EXCEPTION
      'KIMOXA: Mobile Money is required for all new orders'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_online_payment_only ON public.orders;

CREATE TRIGGER trg_orders_online_payment_only
BEFORE INSERT OR UPDATE OF payment_method
ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.enforce_online_only_new_orders();
