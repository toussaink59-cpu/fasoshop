-- Migration 056 — conserver la trace d'un versement coursier annulé.
-- Jusqu'ici une commande annulée supprimait la ligne 'due'. On autorise
-- désormais le statut 'voided' (trace d'audit) avec date et motif.
-- Aucune ligne existante n'est modifiée.

ALTER TABLE courier_payouts
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS void_reason TEXT;

ALTER TABLE courier_payouts DROP CONSTRAINT IF EXISTS courier_status_check;
ALTER TABLE courier_payouts
  ADD CONSTRAINT courier_status_check CHECK (status IN ('due','paid','voided'));
