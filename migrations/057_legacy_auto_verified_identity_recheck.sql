-- Migration 057 — séparer l'approbation historique de la preuve KYC.
--
-- Avant la séparation des deux parcours, l'activation d'une boutique faisait
-- passer automatiquement identity_verification_status à 'verified' et pouvait
-- approuver ses justificatifs sans renseigner identity_reviewed_by.
-- Ces anciennes valeurs ne prouvent donc pas un examen KYC indépendant.
--
-- On ne modifie ni shops.status, ni les produits, ni les fichiers privés.
-- Les pièces concernées redeviennent examinables depuis l'espace admin.
-- Une décision KYC manuelle future renseignera identity_reviewed_by.
--
-- Idempotente : seules les boutiques encore marquées verified sans preuve
-- d'examen nominatif sont reclassées.
--
-- La transaction est gérée par db/migrate.js (une transaction par migration).
-- Ne pas ajouter BEGIN/COMMIT ici : le runner inscrit aussi la migration dans
-- schema_migrations avant de valider cette même transaction.

WITH legacy_auto_verified AS (
  SELECT s.id
  FROM shops s
  WHERE s.identity_verification_status = 'verified'
    AND s.identity_reviewed_by IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM shop_verification_documents d
      WHERE d.shop_id = s.id
        AND d.document_type = 'identity'
        AND d.status = 'approved'
        AND d.reviewed_by IS NOT NULL
    )
),
reset_shops AS (
  UPDATE shops s
  SET identity_verification_status = CASE
        WHEN s.id_document_url IS NOT NULL THEN 'legacy_review'
        WHEN EXISTS (
          SELECT 1
          FROM shop_verification_documents d
          WHERE d.shop_id = s.id
            AND d.document_type = 'identity'
            AND d.status IN ('pending', 'approved')
        ) THEN 'pending'
        ELSE 'not_started'
      END,
      identity_reviewed_at = NULL,
      identity_reviewed_by = NULL,
      identity_review_note = NULL
  FROM legacy_auto_verified legacy
  WHERE s.id = legacy.id
  RETURNING s.id
)
UPDATE shop_verification_documents d
SET status = 'pending',
    reviewed_by = NULL,
    reviewed_at = NULL,
    review_note = NULL
WHERE d.shop_id IN (SELECT id FROM reset_shops)
  AND d.document_type = 'identity'
  AND d.status = 'approved';
