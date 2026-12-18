# Kimoxa — registre des sous-traitants et transferts internationaux

> **Statut :** registre initial de travail — version 1.0, 15 décembre 2026.  
> **Objet :** inventaire des services techniques qui hébergent, stockent, transmettent ou traitent des données de Kimoxa. Les éléments non vérifiés sont expressément marqués « à confirmer ». Ce registre ne vaut ni DPA signé, ni autorisation de transfert, ni validation juridique.

## 1. Règle de conformité retenue

La loi n° 037-2026/ALP s’applique aux traitements relevant de son champ même lorsque le responsable établi au Burkina Faso fait traiter les données à l’étranger.

Principales exigences à suivre :

- **Article 10 — sous-traitance :** sélectionner un prestataire présentant des garanties suffisantes et conclure une convention écrite qui définit les opérations autorisées et le sort des données à la fin du contrat ; sécurité et confidentialité doivent être encadrées.
- **Article 13 — transparence :** informer les personnes des finalités, catégories de données, destinataires et autres informations prévues par la loi.
- **Article 22 — registre :** pour un traitement à grande échelle, tenir un registre documentant notamment finalités, bases légales, catégories de données et de personnes, destinataires, durées, sécurité, transferts internationaux, sous-traitants et éventuelles analyses d’impact.
- **Articles 23–24 — sécurité et incidents :** mettre en œuvre des mesures techniques et organisationnelles et notifier à l’autorité compétente certaines violations dans les 48 heures suivant leur découverte lorsqu’elles présentent un risque pour les droits et libertés.
- **Articles 46–48 — transferts internationaux :** vérifier l’adéquation du pays ou de l’organisation de destination et respecter les formalités prévues, dont l’autorisation préalable de l’organe compétent, les clauses de confidentialité et de réversibilité ainsi que les mesures de sécurité. L’article 48 prévoit des dérogations précises, à examiner au cas par cas.

**Un DPA ou une certification étrangère ne suffit donc pas, à elle seule, à démontrer que le transfert régulier de données depuis Kimoxa respecte les articles 46–48.** Les mécanismes contractuels standards doivent aussi être examinés au regard de l’article 47 et de leur éventuelle reconnaissance par l’autorité burkinabè compétente.

## 2. État initial des prestataires repérés

Inventaire réalisé à partir du code de la branche `fix/kimoxa-buyer-vendor-audit-followup`, commit `af4d405bf8127b83311ef06d96003203ec0bb107`, et des métadonnées de projet consultées le 15 décembre 2026. Une région de calcul n’est pas automatiquement la région de stockage des fichiers, des sauvegardes ou des accès support.

| Prestataire / service | Usage observé dans Kimoxa | Données concernées | Localisation connue | État documentaire et actions |
|---|---|---|---|---|
| **Neon — PostgreSQL** | Base de données principale via `lib/db.js` | Comptes, coordonnées, boutiques, éléments d’identification vendeur, commandes, adresses et coordonnées, paiements, journaux et acceptations légales | Région du projet confirmée : `aws-eu-west-2`, Londres (Royaume-Uni). Vérifier séparément réplication, sauvegardes et accès support. | DPA public à examiner et à rattacher au contrat réellement applicable. Obtenir la liste des sous-traitants, la rétention, les lieux de sauvegarde et les modalités de restitution/suppression. Formalité de transfert à instruire. |
| **Vercel — hébergement et fonctions** | Déploiement Next.js, fonctions serveur, CDN et routage | Requêtes, sessions, données nécessaires à l’exécution, métadonnées techniques et journaux | Dernier déploiement **Preview** examiné : région `iad1` (Washington, D.C., États-Unis). Ce constat ne prouve pas la région du déploiement Production ni celle du stockage Blob. Le DPA Vercel indique des installations principales aux États-Unis et des sauvegardes globalement répliquées. | Vérifier le plan et le contrat : le DPA public actuel précise son champ contractuel pour les plans Pro/Enterprise. Récupérer la liste courante des sous-traitants et leurs lieux, y compris les sauvegardes et le support. Formalité de transfert à instruire. |
| **Vercel Blob — stockage de fichiers** | Upload de photos de produits, justificatifs vendeurs et images de conversations | Photos produits destinées à être publiques ; justificatifs d’identité/professionnels et images de conversation potentiellement personnelles | Stores vérifiés le 15 décembre 2026 : `fasoshop-images-public1` — public, région `cdg1` (Paris), variable `FASOIMG_READ_WRITE_TOKEN` ; `fasoshop-image` — privé, région `iad1` (Washington), variable `BLOB_READ_WRITE_TOKEN`. Un autre store `fasoshop-blob` apparaît privé en `iad1` mais est associé à une variable nommée `BLOB_PUBLIC_READ_WRITE_TOKEN` ; son usage doit être clarifié. | Le code produit utilise le store public. Les nouveaux justificatifs et pièces jointes privées utilisent le store privé `BLOB_READ_WRITE_TOKEN` (ou l’alias `PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN`). Vérifier la couverture des environnements Preview/Production, la rétention, les sauvegardes, les journaux d’accès, la suppression et le plan de migration des anciens fichiers encore publics ou stockés en data URL. |
| **Resend — emails transactionnels** | `lib/email.js` et `lib/emailVerification.js` | Adresses email, noms, liens/jetons de vérification, contenu de notifications et éventuellement informations de commande | Pays et lieux de traitement effectifs à confirmer dans le DPA et la liste des sous-traitants. | DPA public disponible ; vérifier l’acceptation applicable au compte, la liste des sous-traitants, le suivi ouvert/clics, la rétention et le contenu effectivement envoyé. |
| **Google — OAuth / profil** | `app/api/auth/google/route.js` et callback ; scopes `openid email profile` | Identifiant OAuth, email, nom et photo de profil si retournée ; métadonnées d’authentification | Traitement par Google ; entité contractante, lieux de traitement et accès ultérieurs à confirmer selon les conditions du service OAuth utilisé. | Examiner les conditions Google API Services User Data Policy et les conditions OAuth applicables. Ne pas supposer que le DPA Google Cloud/Workspace s’applique automatiquement à l’authentification grand public. |
| **Upstash — Redis** | Limitation de débit en production dans `lib/rate-limit.js` | Clés de limitation dérivées notamment de l’adresse IP et de l’identifiant utilisateur ; vérifier le contenu exact des clés et leur hachage | Région de la base Redis et éventuels lieux de support à confirmer dans la console Upstash. | DPA et liste des sous-traitants disponibles dans la documentation légale Upstash ; obtenir la région, les durées de conservation et la preuve contractuelle. |
| **Sentry — erreurs et performance** | Configuration serveur/Edge en production | Traces, exceptions, routes et métadonnées techniques ; le code désactive `sendDefaultPii` et retire notamment email, IP, corps de requête et cookies | Région du projet et lieux de traitement/sous-traitants à confirmer dans l’organisation Sentry. | Obtenir/valider le DPA via Legal & Compliance, la liste des sous-traitants et la région. Tester le masquage des paramètres, URL, messages d’erreur et contextes susceptibles d’inclure des identifiants. |
| **Plausible — analytics** | Script chargé uniquement si `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` est défini | Données de fréquentation et métadonnées de navigation. La documentation indique que chaque requête transmet IP et User-Agent, transformés en identifiant journalier par hachage et sel rotatif ; les IP/UA bruts ne sont pas conservés sur disque selon Plausible. | Documentation officielle : serveurs principaux à Falkenstein (Allemagne, Hetzner), base et exports chez UpCloud (Finlande), CDN assuré par Bunny (entreprise slovène ; emplacement de traitement/routage effectif à confirmer). Plausible déclare que les données visiteurs restent dans l’UE. Vérifier la configuration et le DPA effectivement applicables au compte Kimoxa. | DPA public : `https://plausible.io/dpa`. Confirmer si le script est activé en Production et la configuration du domaine ; archiver la version du DPA acceptée et vérifier les sous-traitants et les lieux de traitement. |
| **LigdiCash — paiement** | Adaptateur API présent dans `lib/payment/adapters/ligdicash.js` ; appels vers `app.ligdicash.com` | Nom/prénom et email client, référence de transaction, montant, devise et données de statut du paiement | Entité contractante, pays de traitement, hébergement et sous-traitants à confirmer dans le contrat marchand. | Obtenir le contrat marchand et les clauses de traitement, la politique de conservation, les sous-traitants, les pays et les procédures d’incident. Vérifier le fournisseur réellement sélectionné en Production sans divulguer les clés secrètes. |
| **CinetPay — paiement** | Adaptateur présent, mais `lib/cinetpay.js` est encore un stub qui lève une erreur sans appel réseau | Aucune transmission réelle n’est effectuée par ce stub | Non applicable tant que le service n’est pas réellement activé. | Ne pas le classer comme prestataire de traitement actif sur la seule présence du code. Avant activation : contrat, identité de l’entité, pays, DPA, sous-traitants et transfert à examiner. |

## 3. Cartographie complémentaire des flux de données

| Flux | Constat technique | Point de contrôle |
|---|---|---|
| Justificatif d’identité vendeur | `app/api/vendor/shop/route.js` accepte une image JPEG encodée en data URL et enregistre la valeur dans le champ `id_document_url` de la boutique. | Confirmer le schéma et le lieu de stockage effectif ; remplacer si nécessaire le stockage en clair/data URL par un stockage privé adapté ; vérifier les droits de lecture, la journalisation, le chiffrement, la rétention et la purge. |
| Consultation de la boutique vendeur | Le GET du même endpoint fait `SELECT * FROM shops` et renvoie la ligne au vendeur connecté ou à l’administrateur. | Réduire les champs retournés et séparer les données privées de vérification des données de boutique. |
| Images produits | `app/api/vendor/upload/route.js` stocke les images via Vercel Blob avec `access: "public"`. | Conserver le caractère public uniquement pour les médias destinés à être publiés ; filtrer toute donnée personnelle non destinée au public. |
| Images de conversation | Les nouveaux uploads via `app/api/conversations/[id]/upload/route.js` utilisent le store privé ; les anciennes lignes `messages.image_url` peuvent encore contenir des URL publiques. | Tester les uploads privés et l’accès par participant ; inventorier puis migrer les anciennes pièces jointes publiques avant de supprimer les objets historiques. |
| Adresses et localisation | `app/api/addresses/route.js` enregistre adresse texte, téléphone et coordonnées latitude/longitude. | Identifier tous les destinataires, les durées, les accès vendeur/livreur et le traitement éventuel par des services cartographiques externes. |
| Limitation de débit | Les clés sont construites à partir des IP et d’identifiants ; la politique de limitation doit être examinée avec la configuration Upstash. | Définir une durée courte, vérifier le hachage et ne pas conserver les IP plus longtemps que nécessaire. |
| Journalisation et erreurs | Sentry est configuré avec des filtres PII, mais les exceptions et traces peuvent contenir d’autres données. | Tester la redaction des URL, paramètres, identifiants, noms de fichiers et messages d’erreur. |

## 4. Registre opérationnel à maintenir

Une ligne par service et par relation contractuelle. Ajouter une nouvelle ligne lorsqu’un nouveau service ou un nouveau sous-traitant reçoit des données.

| Champ du registre | Contenu attendu |
|---|---|
| Identifiant / nom du prestataire | Entité juridique exacte, pas seulement le nom commercial |
| Service et finalité | Fonction précise utilisée par Kimoxa |
| Rôle | Sous-traitant, responsable indépendant ou rôle mixte à qualifier |
| Catégories de personnes | Acheteurs, vendeurs, visiteurs, administrateurs, livreurs |
| Catégories de données | Identité, coordonnées, commande, paiement, localisation, logs, images |
| Base légale et instructions | Finalité, base retenue et instructions documentées |
| Pays de traitement initial | Pays physique de la base, du stockage ou du service |
| Pays de sauvegarde / accès support | Pays de réplication, de reprise et d’accès à distance |
| Sous-traitants ultérieurs | Nom légal, fonction, pays et type de données reçues |
| Contrat principal | Référence, date, entité signataire, version des conditions |
| DPA / convention de sous-traitance | Existe / absent / signé ou accepté / date / plan applicable |
| Confidentialité et sécurité | Confidentialité, chiffrement, contrôle d’accès, incidents, audits |
| Conservation et suppression | Durée, modalités de suppression, sauvegardes et délai de purge |
| Réversibilité | Export, format, délai, coût, suppression après migration |
| Transfert international | Oui / non / à déterminer ; pays et catégories de données concernés |
| Adéquation / garanties | Évaluation, mécanisme contractuel et fondement de l’article 47 |
| Autorisation préalable | Autorité saisie, date, référence et décision |
| Statut de conformité | À documenter / pièces demandées / analyse / formalité en cours / validé / remplacement requis |
| Responsable interne | Personne chargée du suivi |
| Prochaine revue | Date ou déclencheur de réexamen |

### Fiche de suivi vierge — à dupliquer

| Champ | Valeur |
|---|---|
| Prestataire / entité juridique | À compléter |
| Service / finalité | À compléter |
| Données / personnes concernées | À compléter |
| Pays d’hébergement et de traitement | À confirmer |
| Pays des sauvegardes / support | À confirmer |
| Sous-traitants ultérieurs | À obtenir |
| Contrat principal | À obtenir |
| DPA / convention | À obtenir et vérifier |
| Sécurité / chiffrement | À documenter |
| Rétention / suppression | À documenter |
| Réversibilité / export | À documenter |
| Transfert international | Oui / non / à déterminer |
| Analyse des articles 46–48 | À instruire |
| Demande d’autorisation préalable | À instruire avec l’autorité compétente |
| Responsable / échéance | À attribuer |
| Décision | En attente |

## 5. Dossier à demander à chaque prestataire

Demander, selon la nature du service :

1. Le nom juridique, l’adresse, le pays d’établissement et l’entité qui signe le contrat.
2. Le contrat principal, les conditions applicables au plan réellement utilisé et la date d’acceptation.
3. Le DPA ou convention de sous-traitance applicable à Kimoxa, avec ses annexes.
4. La liste actuelle des sous-traitants ultérieurs, leur fonction et leur pays de traitement.
5. Les lieux de traitement, de stockage, de sauvegarde, de reprise après sinistre et d’accès support.
6. Les catégories de données traitées, finalités, durées, modalités de suppression et éventuelles utilisations secondaires.
7. Les engagements de confidentialité, chiffrement, accès, audit, notification d’incident et assistance aux demandes des personnes.
8. Les clauses de réversibilité, d’export, de restitution et de suppression à la fin du contrat.
9. Les mécanismes contractuels invoqués pour les transferts, afin de les examiner au regard des articles 46–47.

## 6. Plan d’action priorisé

| Priorité | Action | Résultat attendu |
|---|---|---|
| **P0** | Confirmer les flux et régions de Neon Production, Vercel Production, Blob et sauvegardes | Cartographie de localisation exacte, distincte par service |
| **P0** | Obtenir les DPA et contrats de Neon et Vercel ; confirmer le plan Vercel et le DPA applicable | Base contractuelle vérifiable |
| **P0** | Demander à l’autorité compétente la procédure de déclaration/autorisation des transferts réguliers | Démarche officielle et interlocuteur confirmé |
| **P1** | Obtenir les DPA, lieux et listes de sous-traitants Resend, Upstash et Sentry | Registre complété pour les services techniques |
| **P1** | Obtenir le contrat marchand et les flux de données de LigdiCash | Cartographie des paiements et responsabilités |
| **P1** | Revoir les images de conversation publiques et les justificatifs vendeurs dans la base | Réduction des risques d’exposition |
| **P2** | Confirmer l’activation réelle de Google OAuth et Plausible en Production | Distinguer fonctionnalités présentes dans le code et flux réellement actifs |
| **P2** | Écarter CinetPay de l’inventaire actif jusqu’au branchement réel | Éviter de déclarer un transfert qui n’existe pas encore |
| **P2** | Réviser la politique de confidentialité après confirmation des pays et prestataires | Information exacte des utilisateurs |

**Ne pas migrer ou désactiver précipitamment la base de données ou les paiements.** Une migration doit être préparée avec sauvegarde, test, plan de retour arrière, contrôle d’intégrité et décision sur la continuité du service. En revanche, ne pas ajouter de nouveaux flux de données personnelles vers un prestataire non évalué sans examen préalable.

## 7. Ressources officielles et contractuelles

### Textes burkinabè

- [Loi n° 037-2026/ALP — PDF LegiBurkina](https://legiburkina.gov.bf/documents/01a1537f-ab52-7355-a6fc-fe0adcb78dc4/download)
- [Fiche LegiBurkina de la loi n° 037-2026/ALP](https://legiburkina.gov.bf/documents-publics/01a1537f-ab52-7355-a6fc-fe0adcb78dc4)
- [Loi n° 045-2009/AN — PDF du ministère](https://www.mdenp.gov.bf/fileadmin/user_upload/storages/documents/Loi_N___045-2009_portant_reglementation_des_services_de_transactions_electroniques_au_BF.pdf)
- [Loi organique n° 038-2026/ALP — fiche LegiBurkina (ARCOD)](https://legiburkina.gov.bf/documents-publics/01a14ef5-cac1-7334-93be-a0f311b1620b)
- [CIL Burkina Faso — textes et décrets publiés](https://cil.bf/)

### Portails contractuels des prestataires

- [Neon — Data Processing Agreement (DPA)](https://neon.com/pdf/DPA.pdf) et [sous-traitants](https://neon.tech/subprocessors)
- [Vercel — DPA](https://vercel.com/legal/dpa) et [Trust Center / sous-traitants](https://security.vercel.com)
- [Resend — DPA](https://resend.com/legal/dpa) et [sous-traitants](https://resend.com/legal/subprocessors)
- [Upstash — documents juridiques et DPA](https://upstash.com/docs/common/help/legal)
- [Sentry — DPA / Legal & Compliance](https://sentry.io/legal/dpa/) et [sous-traitants](https://sentry.io/legal/subprocessors/)
- [Plausible — DPA](https://plausible.io/dpa), [sécurité et sous-traitants](https://plausible.io/security)
- [Google — politique d’utilisation des données des API](https://developers.google.com/terms/api-services-user-data-policy)

Les pages publiques facilitent la collecte des pièces mais ne prouvent pas, à elles seules, que Kimoxa a accepté le bon contrat ni que le transfert a reçu l’autorisation burkinabè requise.

## 8. Note sur l’entrée en vigueur

La loi n° 037-2026/ALP a été promulguée par le décret n° 2026-1034/PF du 22 septembre 2026. Son article 67 prévoit un délai de six mois à compter de son entrée en vigueur. La fiche LegiBurkina consultée n’affichant pas de référence au Journal officiel, la date exacte de départ du délai doit être confirmée dans la publication officielle avant de fixer une échéance de calendrier.

---

**État de cette version :** inventaire initial et plan d’obtention des documents. Aucune DPA n’a été signée, aucune autorisation de transfert n’a été délivrée ou demandée par ce document, aucune configuration fournisseur n’a été modifiée et aucune migration n’a été exécutée.
