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

`041_ligdicash_provider_tokens.sql` ajoute les colonnes de stockage du token
retourné par LigdiCash pour les paiements de commandes et les sponsorings.
Elle réconcilie également les champs de paiement de sponsoring
`duration_days`, `price_fcfa` et `payment_id`, ainsi que leur index de recherche.

Le callback public n'est jamais considéré comme une preuve de paiement :
KIMOXA extrait l'identifiant marchand, relit le token stocké et vérifie le
statut, le montant et l'identifiant de transaction via l'API serveur
`checkout-invoice/confirm` avant toute transition financière.

La migration a été appliquée et contrôlée sur des branches Neon isolées,
jamais sur Production. À revalider sur une branche issue de Production avant
toute application en production.


## Migration 042 — réconciliation périodique LigdiCash

`042_ligdicash_reconciliation.sql` ajoute `provider_last_checked_at` et
`provider_reconciliation_paused_at` aux tables `payments` et
`sponsorship_requests`, avec des index partiels. Le premier champ cadence les
appels de confirmation ; le second suspend les relances automatiques après une
incohérence nécessitant une revue manuelle. Le statut financier reste inchangé.

La route `/api/cron/reconcile-ligdicash` réutilise le webhook existant afin que
le traitement métier, le contrôle du token, du montant, de la référence et les
verrous transactionnels restent centralisés. Les transactions `pending`
continuent d'être vérifiées à cadence progressive ; elles ne sont jamais
transformées automatiquement en échec par le Cron. Lorsqu'une incohérence est
signalée pour revue manuelle, les vérifications Cron sont suspendues pour cette
transaction, mais un callback public ultérieur peut toujours la traiter.

Sur l'équipe Vercel Hobby, le déploiement utilise Vercel Schedules toutes les
15 minutes avec une fenêtre de jitter de 15 minutes. Les exécutions restent
protégées par `CRON_SECRET`. La tâche est sans effet tant que
`PAYMENT_PROVIDER` n'est pas `ligdicash`.

Migration à appliquer et tester sur une branche Neon isolée avant la
Production.


## Migration 043 — vérification obligatoire de l'adresse e-mail

`043_email_verification.sql` ajoute `users.email_verified_at` et la table `email_verification_tokens`. Les jetons sont stockés hachés, expirent après 24 heures et ne peuvent être consommés qu'une seule fois. Les inscriptions par mot de passe restent bloquées sur les pages et API privées jusqu'à la confirmation explicite. Les comptes existants sans date de vérification restent non vérifiés et doivent suivre le même parcours. Les comptes Google ne sont considérés vérifiés que si le fournisseur confirme `email_verified=true`.

Le lien GET ne consomme pas le jeton : la confirmation effective se fait par POST explicite afin d'éviter qu'un scanner automatique d'e-mails ne valide le compte à la place de l'utilisateur.

À appliquer après les migrations 040–042, sur une branche Neon isolée avant toute application en Production.

## Migration 044 — fenêtres PostgreSQL pour le rate-limit

`044_postgres_rate_limit_windows.sql` crée les compteurs atomiques de fenêtres
de limitation dans PostgreSQL. Chaque clé est stockée sous forme d'empreinte
SHA-256 ; les adresses IP, e-mails et identifiants bruts ne sont pas conservés
dans cette table.

Ce backend est opt-in via `RATE_LIMIT_STORAGE=postgres`, uniquement sur une
Preview Vercel isolée ou en développement local non-production. En Production,
Upstash Redis reste le backend obligatoire. Une erreur PostgreSQL en mode
explicitement activé bloque la requête (fail-closed), sans repli vers une
mémoire locale non partagée.

La migration a été appliquée et testée sur une branche Neon Preview isolée ;
ne pas l'appliquer directement sur la branche Neon Production.


## Migration 045 — remise vendeur et fenêtre de 72 heures

`045_handover_confirmation_window.sql` ajoute à chaque ligne de ledger l'horodatage de notification de remise et l'échéance de libération à 72 heures. Le délai est calculé à partir de la création de la notification in-app adressée à l'acheteur, et non de la création de la commande ni de la simple expédition. Les lignes historiques encore retenues sont réconciliées à partir de leur premier événement `shipped` dans `order_status_history`.

La table `order_disputes` conserve les signalements de l'acheteur et leur suivi administratif. Un litige ouvert bloque la libération des fonds. Cette migration ne réalise aucun transfert Mobile Money automatique : elle prépare uniquement la disponibilité du solde dans l'espace vendeur après échéance et en l'absence de litige.

À appliquer et tester sur une branche Neon isolée avant toute application en Production.


## Migration 046 — demandes de modification boutique

`046_shop_change_requests.sql` crée une file d'approbation pour les changements de ville et de destination Mobile Money. Les anciennes valeurs, nouvelles valeurs, motifs, décisions, administrateur et horodatages sont conservés pour audit. Un seul changement en attente est autorisé par boutique et par type.

Le vendeur ne peut plus modifier directement une ville ou une destination Mobile Money déjà enregistrée ; la première saisie reste possible. Les demandes approuvées mettent à jour la boutique dans une transaction administrative. Aucune configuration de prestataire ni opération de reversement n'est modifiée.

À appliquer et tester sur une branche Neon isolée avant toute application en Production.


## Migration 049 — annulation des commandes sans paiement après 24 heures

La fenêtre de paiement des nouvelles commandes est de 24 heures à compter
de leur création. Les anciennes commandes encore en attente et non payées
sont réalignées sur cette échéance, sans toucher aux commandes déjà payées
ou à un statut opérationnel différent.

La migration crée une outbox transactionnelle pour les e-mails d'annulation.
Une commande ne crée qu'une seule notification e-mail ; les échecs d'envoi
sont réessayés. Les tentatives de paiement encore "initiated" restent en
attente de confirmation/réconciliation du fournisseur et ne sont pas annulées
tant que leur issue n'est pas connue.

Le Cron protégé par CRON_SECRET s'exécute toutes les 15 minutes. La règle
s'applique donc dès l'échéance de 24 heures au prochain passage du Cron.


## Migration 050 — profil vendeur et médias privés (préparée, non appliquée)

`050_private_media_vendor_profile.sql` prépare les déclarations de forme
juridique et de nature d'activité du vendeur, les informations d'entreprise
lorsqu'elles sont applicables, ainsi que les chemins privés des justificatifs
d'identité et des images de conversation.

La migration est additive et idempotente. Elle ne déplace ni ne supprime les
anciens justificatifs base64 stockés dans `shops.id_document_url`, ni les
anciennes images publiques stockées dans `messages.image_url`. Une route
administrative protégée conserve temporairement la lecture des anciens
justificatifs.

**État au 15 décembre 2026 :** fichier préparé sur une branche GitHub de
proposition. Il n'a été appliqué ni sur Preview ni sur Production. Avant
application, vérifier le schéma de la branche Neon de test et exécuter les
tests de migration. Aucune application en Production n'est autorisée par ce
changement.
