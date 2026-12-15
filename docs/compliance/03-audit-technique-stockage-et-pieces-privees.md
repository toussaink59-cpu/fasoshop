# Kimoxa — audit technique des stockages, transferts et pièces privées

> **État au 15 décembre 2026 — branche de travail de conformité.**  
> Ce document complète l'inventaire initial des prestataires. Il distingue les régions vérifiées des lieux encore inconnus. Une région de calcul ne prouve pas la région de sauvegarde, de support ou de stockage.

## 1. Régions vérifiées

| Service / magasin | Région confirmée | Accès et usage observés | Situation de conformité |
|---|---|---|---|
| Neon PostgreSQL — base du projet Kimoxa | `aws-eu-west-2` — Londres, Royaume-Uni | Base applicative : utilisateurs, vendeurs, boutiques, commandes, adresses, paiements, traces et éléments de vérification | Transfert international à documenter et à régulariser |
| Vercel — dernier déploiement Preview examiné | `iad1` — Washington, D.C., États-Unis | Exécution des fonctions et de l'application sur le déploiement Preview du 15 décembre 2026 | Confirmer séparément Production, logs, sous-traitants et sauvegardes |
| Vercel Blob — `fasoshop-images-public1` | `cdg1` — Paris, France | Magasin public utilisé par le code d'upload produit via `FASOIMG_READ_WRITE_TOKEN` | Les images de produits sont destinées à être publiées ; vérifier que les fichiers ne contiennent pas d'informations personnelles non destinées au public |
| Vercel Blob — `fasoshop-image` | `iad1` — Washington, D.C., États-Unis | Magasin privé du projet, relié à `BLOB_READ_WRITE_TOKEN` dans la configuration vérifiée | Transfert international ; ne pas utiliser pour les pièces personnelles avant régularisation |
| Vercel Blob — `fasoshop-blob` | `iad1` — Washington, D.C., États-Unis | Autre magasin privé relié au projet ; utilisation applicative à confirmer | Transfert international potentiel ; vérifier l'usage et les objets réellement stockés |

## 2. Flux de médias avant et après le correctif de cette branche

### Justificatifs d'identité vendeurs

**Avant le correctif :** le tableau de bord compressait la pièce et envoyait une Data URL JPEG à `PATCH /api/vendor/shop`. Le champ `shops.id_document_url` conservait cette Data URL dans la base Neon située à Londres. La liste administrative renvoyait également la valeur brute au navigateur.

**Dans cette branche :**
- une nouvelle route `POST /api/vendor/shop/identity-document` accepte un fichier image validé par magic bytes ;
- l'API vendeur ordinaire ne retourne plus le contenu ni le chemin de la pièce ;
- les nouveaux fichiers sont prévus dans le Blob privé ;
- l'administration consulte le document via une route protégée qui vérifie son rôle ;
- les anciens justificatifs base64 sont encore lisibles par l'administration via une compatibilité transitoire.

**Verrou juridique :** le magasin privé identifié pour `BLOB_READ_WRITE_TOKEN` se trouve à Washington, D.C. Le nouvel upload est donc désactivé par défaut. Il ne doit être activé qu'après DPA, analyse des pays, garanties contractuelles et formalités de transfert applicables.

### Images de conversation

**Avant le correctif :** `app/api/conversations/[id]/upload/route.js` choisissait le token du magasin public et utilisait `access: "public"`. Une image envoyée dans une conversation pouvait donc être lue par toute personne disposant de son URL.

**Dans cette branche :**
- un nouveau fichier est stocké en accès privé ;
- l'upload crée directement un message lié au chemin privé ;
- le navigateur ne reçoit pas le chemin de stockage ;
- la lecture vérifie que le demandeur est un participant à la conversation ;
- les anciennes images avec `image_url` continuent d'être affichées comme médias historiques.

**Verrou juridique :** l'upload privé utilise le stockage privé de la région iad1 et reste désactivé par défaut. Les anciennes URLs publiques ne sont pas automatiquement supprimées ou migrées ; elles nécessitent un inventaire et un plan de traitement spécifique.

### Images de produits

Les images de produits sont destinées à être visibles du public. Leur stockage public peut être adapté à cet usage, sous réserve de ne pas y placer des pièces d'identité, des images de conversation, des documents de commande ou d'autres données non destinées à la publication.

## 3. Mécanisme de blocage des nouveaux transferts média

La branche introduit `KIMOXA_PRIVATE_MEDIA_ENABLED` avec une valeur par défaut `0` dans l'exemple de configuration.

Les routes de dépôt de justificatifs et d'images de conversation exigent simultanément :
- `KIMOXA_PRIVATE_MEDIA_ENABLED=1` ;
- un `BLOB_READ_WRITE_TOKEN` correspondant à un magasin privé.

L'indicateur ne doit pas être activé en Production avant la revue des contrats, des lieux de traitement et des formalités burkinabè applicables. Le simple fait que l'API Blob soit privée ne supprime pas le transfert international.

## 4. Autres prestataires — informations manquantes

Les lieux effectifs de traitement, de sauvegarde, de support et les sous-traitants ultérieurs restent à confirmer pour :
- Resend (emails transactionnels) ;
- Google OAuth et les polices Google chargées par Next.js ;
- Upstash Redis (limitation de débit) ;
- Sentry (erreurs et performance) ;
- Plausible (si le domaine analytics est activé) ;
- le prestataire de paiement réellement configuré.

CinetPay figure dans le code mais `lib/cinetpay.js` est un stub qui ne réalise pas d'appel réseau. Il ne doit pas être déclaré comme flux actif sur cette seule base.

## 5. Actions avant activation ou publication

1. Confirmer les régions de Production, sauvegardes, réplications et accès support de chaque service.
2. Récupérer et vérifier les DPA et listes de sous-traitants effectivement applicables aux comptes Kimoxa.
3. Identifier les entités juridiques signataires des contrats.
4. Instruire la procédure de transfert international selon les articles 46 à 48 de la loi n° 037-2026/ALP.
5. Maintenir `KIMOXA_PRIVATE_MEDIA_ENABLED=0` tant que les formalités requises ne sont pas achevées.
6. Préparer un inventaire des anciennes pièces base64 dans Neon et des anciennes URLs publiques de conversation.
7. Définir les durées de conservation, les purges, la réversibilité et les réponses aux demandes de droits.
8. Tester les contrôles d'accès des routes admin et conversation avant toute mise en production.

## 6. Changements Git préparés dans cette branche

- Migration additive `050_private_media_vendor_profile.sql`, non appliquée.
- Champs de qualification vendeur : forme du titulaire, nature professionnelle de l'activité, dénomination et adresse d'entreprise, déclaration d'activité réglementée.
- API vendeur avec réponse limitée à `has_identity_document` ; les chemins et Data URLs ne sont pas renvoyés.
- Route de dépôt d'identité vers Blob privé, gated.
- Route de lecture admin authentifiée pour les justificatifs.
- Upload conversation privé gated ; endpoint de lecture limité aux participants.
- Routes de messages qui n'acceptent plus de nouvelles URLs d'image publiques.
- Tests unitaires des garde-fous d'activation et de qualification.

**Aucune migration 050 n'a été appliquée, aucune variable Vercel n'a été modifiée et aucun déploiement de production n'a été effectué dans le cadre de cette branche.**
