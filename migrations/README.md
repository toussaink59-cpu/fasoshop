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

`040_online_payment_required.sql` définit Mobile Money comme méthode par défaut
et ajoute un garde-fou PostgreSQL sur les insertions et changements de méthode
de paiement : toute nouvelle commande doit être créée en `mobile_money`.

Les commandes COD déjà présentes restent conservées pour l'historique ; cette
migration ne les convertit pas et ne déclenche aucun paiement ou remboursement.
À tester sur une branche Neon avant toute application sur la production.
