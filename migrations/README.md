# Migrations — Kimoxa

## Source de vérité

`db/schema.sql` est la source de vérité du schéma. Les fichiers de ce dossier
sont appliqués dans l'ordre (numérique) par `npm run db:migrate` et doivent
toujours être **idempotents** (`IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`
etc.) pour pouvoir être rejoués sans risque sur une base déjà à jour.

## Trou de numérotation 004 → 023

Les migrations 004 à 023 n'existent pas dans ce dossier. Ce n'est pas un
oubli à corriger : les toutes premières évolutions du schéma (juillet-août
2026) ont été appliquées directement en base (console Neon / scripts
ad-hoc sous `db/`) avant que la convention "un fichier de migration versionné
par changement" ne soit adoptée à partir de la migration 024. `db/schema.sql`
reflète bien l'état actuel malgré ce trou — c'est lui qu'il faut consulter
pour connaître le schéma réel, pas la suite des fichiers de `migrations/`.

## Comment ajouter une migration

1. Créer `migrations/0XX_description_courte.sql` (numéro suivant le dernier existant).
2. Écrire du SQL idempotent (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, etc.).
3. Mettre à jour `db/schema.sql` en parallèle pour qu'il reste la référence exacte.
4. Lancer `npm run db:migrate` en local (sur une branche Neon de test, jamais sur la prod directement).
5. `node tests/cases/05-migration-drift.mjs` doit passer (vérifie la cohérence migrations ↔ schéma appliqué).


## Migration 039 — sécurité des retraits et attribution livraison

`039_server_authoritative_manual_payouts.sql` ajoute le lien entre chaque
demande de retrait et les lignes du ledger réservées, ainsi que l'identification
de la boutique pour les frais de livraison gérés par KIMOXA. Elle réconcilie
également le statut de paiement des commandes à partir des paiements réussis.

À appliquer sur une branche Neon de test avant la production.


## Migration 040 — paiement en ligne obligatoire

`040_require_online_payment.sql` définit Mobile Money comme moyen de paiement
par défaut et interdit toute nouvelle commande COD côté base au moyen d'un
trigger ciblé sur les insertions et les modifications explicites de
`payment_method`. Les commandes COD historiques restent modifiables pour
leur traitement (statut, livraison, etc.) tant que leur moyen de paiement
n'est pas réécrit.

La migration a été testée sur une branche Neon isolée : insertion COD rejetée,
mise à jour du statut d'une ancienne commande COD autorisée, défaut
`mobile_money` confirmé et anciennes lignes COD conservées.

À revalider sur une branche Neon issue de Production avant toute application
en production.


## Migration 041 — tokens de confirmation LigdiCash

`041_ligdicash_provider_tokens.sql` ajoute des colonnes dédiées pour conserver
le token retourné par LigdiCash à la création d'un payin, pour les commandes
et les demandes de sponsoring. Le callback public ne fait jamais foi :
l'application revalide le statut et le montant auprès de l'API `confirm`
avec ce token avant toute transition financière.

À appliquer sur une branche Neon de test avant la Production.
