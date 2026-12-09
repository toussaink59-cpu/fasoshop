-- =====================================================
-- Migration 039 — retraits serveur et attribution livraison
-- Idempotente : lie les demandes aux écritures réservées,
-- identifie les frais de livraison par boutique et réconcilie
-- les statuts de paiement à partir des paiements confirmés.
-- =====================================================

ALTER TABLE shop_commission_ledger
  ADD COLUMN IF NOT EXISTS payout_request_id INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payout_requests_id_shop
  ON payout_requests(id, shop_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'shop_commission_ledger_payout_request_shop_fk'
  ) THEN
    ALTER TABLE shop_commission_ledger
      ADD CONSTRAINT shop_commission_ledger_payout_request_shop_fk
      FOREIGN KEY (payout_request_id, shop_id)
      REFERENCES payout_requests(id, shop_id);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_ledger_payout_request
  ON shop_commission_ledger(payout_request_id)
  WHERE payout_request_id IS NOT NULL;

ALTER TABLE courier_payouts
  ADD COLUMN IF NOT EXISTS shop_id INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'courier_payouts_shop_id_fkey'
  ) THEN
    ALTER TABLE courier_payouts
      ADD CONSTRAINT courier_payouts_shop_id_fkey
      FOREIGN KEY (shop_id) REFERENCES shops(id);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_courier_shop_status
  ON courier_payouts(shop_id, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_courier_order_shop_unique
  ON courier_payouts(order_id, shop_id)
  WHERE shop_id IS NOT NULL;

-- Le webhook marque désormais explicitement le statut de paiement.
-- Réconciliation des ventes déjà réglées avant cette version.
UPDATE orders o
SET payment_status = 'paid'
WHERE o.payment_status IS DISTINCT FROM 'paid'
  AND o.status IN ('paid', 'shipped', 'delivered')
  AND EXISTS (
    SELECT 1
    FROM payments p
    WHERE p.order_id = o.id
      AND p.status = 'success'
  );

-- Les demandes déjà ouvertes sont reconstituées depuis les écritures
-- éligibles, plutôt que de conserver un montant déclaré par le navigateur.
-- Une seule demande active par boutique est conservée (la plus récente).
WITH ranked_requests AS (
  SELECT
    id,
    shop_id,
    ROW_NUMBER() OVER (
      PARTITION BY shop_id
      ORDER BY created_at DESC, id DESC
    ) AS request_rank
  FROM payout_requests
  WHERE status IN ('pending', 'approved')
),
chosen_requests AS (
  SELECT id, shop_id
  FROM ranked_requests
  WHERE request_rank = 1
),
eligible AS (
  SELECT l.id AS ledger_id, r.id AS request_id
  FROM shop_commission_ledger l
  JOIN chosen_requests r ON r.shop_id = l.shop_id
  JOIN orders o ON o.id = l.order_id
  WHERE l.payout_status = 'released'
    AND l.delivery_status = 'delivered'
    AND l.payout_request_id IS NULL
    AND o.payment_status = 'paid'
    AND EXISTS (
      SELECT 1
      FROM payments p
      WHERE p.order_id = o.id
        AND p.status = 'success'
    )
),
linked AS (
  UPDATE shop_commission_ledger l
  SET payout_request_id = e.request_id
  FROM eligible e
  WHERE l.id = e.ledger_id
    AND l.payout_request_id IS NULL
  RETURNING l.payout_request_id, l.payout_amount
),
totals AS (
  SELECT
    payout_request_id,
    ROUND(SUM(payout_amount))::INTEGER AS amount
  FROM linked
  GROUP BY payout_request_id
)
UPDATE payout_requests pr
SET
  amount = totals.amount,
  admin_notes = CASE
    WHEN totals.amount < 1000 THEN 'Demande à renouveler : solde éligible inférieur au minimum.'
    ELSE pr.admin_notes
  END,
  status = CASE
    WHEN totals.amount < 1000 THEN 'rejected'
    ELSE pr.status
  END,
  processed_at = CASE
    WHEN totals.amount < 1000 THEN NOW()
    ELSE pr.processed_at
  END
FROM totals
WHERE pr.id = totals.payout_request_id;

-- Ferme les demandes anciennes qui n'ont aucune écriture réservée.
UPDATE payout_requests pr
SET
  status = 'rejected',
  admin_notes = COALESCE(pr.admin_notes || ' | ', '') ||
    'Demande à renouveler : aucune vente payée et livrée éligible après réconciliation.',
  processed_at = NOW()
WHERE pr.status IN ('pending', 'approved')
  AND NOT EXISTS (
    SELECT 1
    FROM shop_commission_ledger l
    WHERE l.payout_request_id = pr.id
  );


-- Les demandes rejetées par la réconciliation ne doivent pas immobiliser
-- les lignes de ledger : elles redeviennent éligibles à une nouvelle demande
-- si les conditions métier restent satisfaites.
UPDATE shop_commission_ledger l
SET payout_request_id = NULL
WHERE l.payout_request_id IN (
  SELECT id
  FROM payout_requests
  WHERE status = 'rejected'
    AND admin_notes LIKE 'Demande à renouveler%'
);
