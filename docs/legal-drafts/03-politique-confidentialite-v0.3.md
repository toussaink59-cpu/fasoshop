# Politique de confidentialité de Kimoxa

> **Projet v0.3 — 15 décembre 2026 — document de travail non publié.**  
> Ce texte doit être complété et validé avant d'être présenté comme politique définitive ou utilisé comme preuve d'information des personnes.

## 1. Responsable du traitement et contact

Le responsable du traitement est **[dénomination légale complète de l'exploitant à compléter]**, **[forme juridique]**, situé à **[adresse géographique complète]** au Burkina Faso.

Contact pour les questions relatives aux données et l'exercice des droits : **contact@kimoxa.com**. Les coordonnées du point de contact ou du délégué, lorsqu'un tel rôle est requis, ainsi que les voies de réclamation auprès de l'autorité compétente doivent être confirmées avant publication.

## 2. Personnes concernées et catégories de données

Selon l'utilisation de la marketplace, Kimoxa peut traiter les données suivantes :

### Acheteurs et utilisateurs de compte
- nom, prénom, adresse email, numéro de téléphone et mot de passe sous forme hachée ;
- date de naissance, nationalité et pays de résidence actuellement demandés à l'inscription ;
- adresses de livraison ou de réception, ville, téléphone et, lorsqu'ils sont renseignés, coordonnées de géolocalisation ;
- commandes, lignes de commande, produits, prix, frais, réductions, statut de paiement et de livraison ;
- messages échangés avec un vendeur ou le support, pièces jointes et réclamations ;
- notifications et préférences de communication.

### Vendeurs et boutiques
- données d'identification et de contact du titulaire ;
- forme déclarée du titulaire (personne physique ou personne morale) et caractère professionnel ou non professionnel déclaré de l'activité ;
- nom de boutique, catégorie, ville et, pour une personne morale, dénomination et adresse de l'entreprise ;
- déclaration indiquant si l'activité peut être réglementée ;
- justificatifs d'identité, type et numéro de pièce transmis pour vérification ;
- informations relatives à l'activité, produits, commandes, frais de livraison et historique des contrôles ;
- numéro et opérateur Mobile Money utilisés pour les demandes de reversement ;
- justificatifs professionnels supplémentaires lorsqu'ils sont applicables et demandés au vendeur concerné.

Les pièces d'identité et justificatifs ne sont pas destinés à être affichés dans les pages publiques de la boutique. Les informations visibles du public sont limitées aux informations professionnelles que la loi impose de rendre accessibles.

### Données techniques et de sécurité
- adresses IP et métadonnées de requête utilisées notamment pour la sécurité et la limitation de débit ;
- journaux d'audit, événements de connexion, erreurs et traces techniques ;
- données de navigation et de mesure d'audience lorsque les outils correspondants sont activés.

### Données de paiement
Kimoxa conserve des références et états de transaction ainsi que certaines données techniques renvoyées par le prestataire. Les données de paiement directement saisies sur l'interface du prestataire sont traitées selon les conditions de ce prestataire. Les champs exacts, la nature des tokens conservés et les données brutes reçues doivent être confirmés à partir du contrat et des flux de production.

## 3. Finalités et fondements

Les données sont utilisées pour :
- créer et administrer les comptes et boutiques ;
- vérifier l'identité et le profil des vendeurs, et demander des justificatifs lorsqu'ils sont applicables ;
- publier les boutiques et produits, traiter les commandes et coordonner la réception ;
- vérifier les paiements et assurer le suivi des demandes de reversement ;
- gérer les messages, notifications, réclamations, retours et litiges ;
- prévenir les accès frauduleux, abus, usurpations, paiements irréguliers et atteintes à la sécurité ;
- respecter les obligations légales, conserver les preuves nécessaires et défendre les droits de Kimoxa ou de ses utilisateurs ;
- mesurer l'utilisation de la plateforme lorsque les outils de mesure sont activés.

La base légale doit être documentée par finalité avant publication. Selon le cas, le traitement peut être nécessaire à l'exécution d'un contrat ou de mesures précontractuelles, au respect d'une obligation légale, ou reposer sur un consentement lorsque celui-ci est requis. La prévention des abus et la sécurité doivent faire l'objet d'une justification et d'une mise en balance adaptées. Kimoxa ne doit pas réutiliser les données pour une finalité incompatible sans information et base légale appropriées.

## 4. Caractère obligatoire ou facultatif des informations

Les champs obligatoires sont ceux nécessaires à la création du compte, à la commande, à la vérification ou à une obligation légale. Les champs facultatifs servent à compléter le profil ou à améliorer le service.

Le formulaire actuel recueille notamment la date de naissance, la nationalité et le pays de résidence pour tous les comptes. La nécessité et la proportionnalité de chacun de ces champs doivent être réévaluées avant publication. Les justificatifs professionnels ne sont pas demandés à tous les vendeurs de manière indistincte : ils sont sollicités lorsque le statut, l'activité ou une exigence réglementaire les rend applicables.

Le refus de fournir une information strictement nécessaire peut empêcher la création du compte, l'activation de la boutique ou l'exécution de la commande concernée. Les conséquences doivent être expliquées au moment de la collecte.

## 5. Destinataires et sous-traitants

Les données strictement nécessaires peuvent être communiquées :
- au vendeur concerné, pour traiter sa commande et organiser la livraison ;
- au prestataire de paiement contractuellement retenu, pour initier, confirmer ou suivre la transaction ;
- aux prestataires techniques d'hébergement, de base de données, de stockage, d'envoi d'emails, de sécurité et de mesure d'audience, selon les services activés ;
- aux membres du personnel Kimoxa habilités et soumis à la confidentialité ;
- aux autorités publiques ou juridictions lorsque la loi l'exige.

Les prestataires repérés dans le code ou la configuration technique comprennent notamment Neon (base de données), Vercel (hébergement et stockage Blob), Resend (emails), Google (connexion OAuth et ressources associées), Upstash (limitation de débit), Sentry (surveillance technique), Plausible (mesure d'audience si activée) et le prestataire de paiement configuré (à nommer après vérification du contrat). CinetPay est présent dans le code mais son adaptateur de paiement est actuellement un stub ; sa présence dans le code ne signifie pas qu'un transfert réel de données est actif.

L'entité juridique contractante, le rôle exact de chaque prestataire, le DPA applicable et la liste des sous-traitants ultérieurs doivent être vérifiés et mentionnés dans la version publique.

## 6. Lieux de traitement et transferts internationaux

L'audit technique réalisé sur la branche de travail a identifié les lieux suivants :
- base Neon du projet : région `aws-eu-west-2` (Londres, Royaume-Uni) ;
- dernier déploiement Preview Vercel examiné : région `iad1` (Washington, D.C., États-Unis) ;
- magasin Blob public utilisé pour les images destinées à être publiées : région `cdg1` (Paris, France) ;
- magasins Blob privés existants du projet : région `iad1` (Washington, D.C., États-Unis).

Ces informations ne suffisent pas à décrire tous les lieux de sauvegarde, de reprise après sinistre, d'accès support ou de sous-traitance. Les régions et sous-traitants de Resend, Google, Upstash, Sentry et du prestataire de paiement doivent être confirmés à partir des contrats et consoles correspondants.

**Un transfert vers l'étranger n'est pas considéré comme régularisé du seul fait que le prestataire publie un DPA ou une certification.** Avant toute publication de cette rubrique et toute activation de nouveaux flux, Kimoxa doit vérifier les articles 46 à 48 de la loi n° 037-2026/ALP, l'adéquation du niveau de protection, les garanties contractuelles obligatoires et la formalité préalable auprès de l'autorité compétente. Les éventuelles dérogations doivent être examinées au cas par cas ; une case générale d'acceptation ne suffit pas à couvrir un transfert récurrent.

À la date de ce projet, les formalités de transfert identifiées ne sont pas documentées comme achevées. La politique définitive devra préciser les destinations réelles et les garanties applicables, sans mentionner un transfert comme autorisé tant que cela n'est pas établi.

## 7. Stockage des justificatifs et pièces jointes

Le code historique a enregistré certaines images de pièces d'identité sous forme de données base64 dans la base Neon. Les anciennes pièces doivent être traitées comme des données personnelles sensibles au plan opérationnel et leurs accès doivent rester strictement limités.

Le nouveau parcours de dépôt prévu utilise un magasin Blob privé et une route authentifiée pour la lecture administrative. Le code de préparation laisse ce mécanisme désactivé par défaut au moyen de `KIMOXA_PRIVATE_MEDIA_ENABLED=0`. Il ne sera activé qu'après régularisation des transferts internationaux, validation du DPA, contrôle des accès et plan de conservation.

Les anciennes images de conversation déjà enregistrées sous forme d'URL publiques peuvent rester accessibles par leur lien historique. Les nouvelles pièces jointes sont prévues pour un stockage privé, également désactivé par défaut jusqu'à régularisation du transfert. Une migration ou suppression des anciens médias doit être planifiée et vérifiée ; elle n'est pas réputée réalisée par la présente politique.

Les images de produits sont destinées à être publiées et peuvent utiliser un stockage public. Les images de conversation et justificatifs ne doivent pas être traités comme des médias publics.

## 8. Durées de conservation

Kimoxa ne doit conserver les données que pendant la durée nécessaire aux finalités annoncées, sous réserve des obligations légales et des besoins légitimes de défense des droits. Les durées précises par catégorie ne sont pas encore suffisamment documentées pour être publiées.

La matrice de conservation à finaliser doit préciser au minimum :
- comptes inactifs et données de profil ;
- justificatifs d'identité et preuves de vérification ;
- justificatifs professionnels et autorisations ;
- commandes, paiements, facturation et reversements ;
- messages et pièces jointes de conversation ;
- réclamations, retours, litiges et journaux d'audit ;
- journaux techniques, sécurité, cookies et mesure d'audience ;
- sauvegardes et délais de purge.

Chaque durée devra préciser le point de départ, la base légale, l'accès autorisé, le sort des sauvegardes et les modalités d'effacement ou d'anonymisation. **Les durées sont un point bloquant avant publication ; aucune durée ne doit être inventée pour compléter la politique.**

## 9. Sécurité et gestion des incidents

Kimoxa met en œuvre des mesures techniques et organisationnelles proportionnées, notamment le contrôle des accès, l'authentification, la limitation de débit, la journalisation, la validation des fichiers reçus, la séparation des médias publics et privés, la gestion des secrets et des procédures de sauvegarde.

Aucune mesure de sécurité ne peut être présentée comme absolue. Les pièces de vérification doivent être accessibles uniquement aux personnes habilitées. Les fichiers privés doivent être servis par une fonction authentifiée, avec des réponses non mises en cache publiquement.

Les violations de données sont gérées conformément aux délais et conditions prévus par la loi n° 037-2026/ALP, notamment l'obligation de notifier l'autorité compétente dans les situations et délais prévus à l'article 24, et d'informer individuellement les personnes lorsque le niveau de risque l'exige.

## 10. Droits des personnes

Les personnes peuvent exercer les droits reconnus par la loi applicable, notamment demander l'accès aux données, la rectification des informations inexactes et l'exercice des autres droits prévus selon le contexte du traitement.

Les demandes peuvent être adressées à **contact@kimoxa.com** en précisant le compte concerné et l'objet de la demande. Kimoxa vérifie l'identité du demandeur avant toute communication ou modification. Les délais, exceptions, voies de recours et coordonnées de l'autorité compétente doivent être confirmés avant publication, en tenant compte de la mise en place effective de l'autorité de contrôle compétente.

## 11. Cookies, traceurs et mesure d'audience

Les cookies strictement nécessaires à la connexion, à la sécurité et au fonctionnement de la plateforme peuvent être utilisés pour fournir le service demandé.

Plausible est référencé dans le code et son script n'est chargé que si le domaine de mesure est configuré. Son activation en Production, ses paramètres et le DPA effectivement accepté doivent être confirmés. Tout outil de mesure ou traceur non essentiel doit être configuré et présenté conformément aux règles applicables, notamment en matière d'information et de consentement lorsque celui-ci est requis.

Les polices de caractères sont chargées via `next/font/google` dans le code actuel. Les appels réseau et les éventuelles données techniques transmis à Google doivent être intégrés à la cartographie des traitements et à l'analyse juridique.

## 12. Mineurs

Le formulaire d'inscription applique actuellement une limite technique d'âge de 15 ans. Le traitement de données de mineurs, leur capacité à créer un compte, les consentements requis et les mesures particulières applicables doivent faire l'objet d'une validation spécifique avant publication.

## 13. Modifications de la politique

La date et la version de la politique sont indiquées en tête. En cas de modification substantielle des finalités, destinataires, données collectées ou transferts, Kimoxa informe les personnes et sollicite une nouvelle acceptation lorsque le droit ou la nature du changement l'exige.

---

### Points bloquants avant publication

1. Compléter le responsable de traitement, son adresse et le contact légal.
2. Vérifier les DPA, sous-traitants, lieux de traitement, sauvegardes et accès support.
3. Régulariser les transferts internationaux et documenter l'autorisation ou le mécanisme juridique applicable.
4. Définir les durées de conservation réelles et les procédures d'effacement.
5. Confirmer le statut de Plausible, Google Fonts, OAuth, Resend, Upstash, Sentry et du prestataire de paiement.
6. Valider les bases légales, droits, délais et autorité compétente sous la loi n° 037-2026/ALP.
7. Revoir les données obligatoires à l'inscription au regard du principe de minimisation.

**Ce projet ne modifie pas la page /politique-confidentialite ni la version d'acceptation 0.2.**
