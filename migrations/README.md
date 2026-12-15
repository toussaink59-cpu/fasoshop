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

## Migration 050 — profil professionnel vendeur et justificatifs privés

`050_vendor_profiles_private_documents.sql` ajoute à `shops` les champs de qualification du titulaire et de l'activité : personne physique/morale, nature professionnelle ou non, description, adresse professionnelle, références RCCM/IFU lorsqu'elles sont applicables, activité réglementée et suivi de vérification. Elle crée `shop_verification_documents`, qui ne conserve que les métadonnées et le chemin opaque d'un objet Blob privé ; les fichiers ne sont pas stockés en clair dans cette table.

La migration est additive. Les anciennes colonnes `id_document_type`, `id_document_number` et `id_document_url` sont conservées pour la compatibilité. Les boutiques qui ont déjà une pièce historique passent au statut `legacy_review` afin que leur dossier soit revu dans le nouveau parcours ; aucune pièce historique n'est supprimée par cette migration.

Les nouvelles pièces doivent être téléversées vers un store Vercel Blob **privé**. Le store public des images produits ne doit jamais être utilisé pour des pièces d'identité ou des images de conversation. L'application lit le token privé depuis `PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN` ou, à défaut, depuis `BLOB_READ_WRITE_TOKEN` qui est relié au store privé `fasoshop-image`. Sans token privé disponible dans l'environnement, l'API refuse l'upload avec une réponse 503.

La préparation CI applique cette migration uniquement après avoir confirmé l'identifiant de la branche Neon dédiée aux tests `br-plain-dawn-ab04q0h1`. Ne pas appliquer directement à Production sans revue, sauvegarde, validation de la branche de test et autorisation explicite.

## Migration 051 — preuve d'acceptation des CGV au checkout

`051_order_cgv_acceptance.sql` ajoute à `orders` la version des CGV acceptée, l'horodatage et le mode d'acceptation. L'API de création de commande exige une case explicitement cochée et une version identique à celle configurée côté serveur dans `lib/legal/documents.mjs`. Les trois valeurs sont enregistrées dans la même transaction que la commande.

Les commandes historiques gardent les trois champs à NULL : aucune acceptation rétroactive n'est inventée. La preuve n'atteste que l'acceptation de la version transmise au checkout ; elle ne certifie pas à elle seule la validité juridique du texte ni l'exécution d'un paiement.

La préparation CI applique cette migration uniquement sur la branche Neon dédiée `br-plain-dawn-ab04q0h1`, après contrôle de son identifiant. Ne pas l'appliquer directement sur Production sans validation, sauvegarde et autorisation explicite.

## Migration 052 — prise de connaissance de l'affichage des informations vendeur

`052_public_seller_information_acknowledgement.sql` ajoute un booléen et un horodatage qui tracent le fait que le vendeur a pris connaissance de l'affichage public des informations professionnelles pertinentes : identité du vendeur, nom commercial, nature de l'activité, localisation et références professionnelles applicables. Cette trace est un accusé de prise de connaissance, et non une prétendue renonciation aux droits du vendeur.

Les nouvelles réponses publiques de la boutique et du checkout n'exposent ces informations qu'après cette confirmation. Les pièces d'identité et les images de justificatifs ne sont jamais incluses dans les réponses publiques. L'activation administrative d'une boutique exige cette confirmation, une pièce d'identité et, lorsque l'activité est déclarée réglementée, une autorisation valide.

Les anciens vendeurs ne sont pas réputés avoir confirmé rétroactivement : leur valeur reste à `false` jusqu'à ce qu'ils utilisent le nouveau formulaire. La préparation CI applique cette migration exclusivement sur la branche Neon dédiée `br-plain-dawn-ab04q0h1`.

## Migration 053 — métadonnées documentaires sans écrasement de l'historique

`053_shop_verification_document_metadata.sql` ajoute au registre privé des justificatifs les champs de sous-type et de référence documentaire. Les nouvelles pièces d'identité (CNI, passeport, permis) conservent ainsi leur type et leur numéro dans leur propre ligne de registre, avec seulement le suffixe du numéro exposé dans les listes d'administration.

Les colonnes historiques `shops.id_document_type`, `shops.id_document_number` et `shops.id_document_url` restent intactes pendant la transition. Le dépôt d'une nouvelle pièce ne remplace donc pas l'ancien chemin ou la data URL ; l'administration peut consulter l'ancien dossier et les nouveaux justificatifs séparément. La migration est ajoutée à la préparation Neon CI isolée.

## Migration 054 — PDF pour les justificatifs professionnels privés

`054_shop_verification_private_pdf.sql` élargit la contrainte de type MIME du registre privé afin d'accepter `application/pdf`. Le serveur vérifie la signature `%PDF-` et limite la taille à 5 Mo. Les pièces d'identité restent limitées aux images JPG, PNG et WEBP ; les justificatifs d'immatriculation, fiscaux et d'autorisation peuvent être transmis en PDF. Aucun document n'est rendu public.
