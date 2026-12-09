# Kimoxa — Mise en production (liste de contrôle)

> Kimoxa détient de l'argent de tiers (acheteurs et vendeurs). Chaque case doit être cochée **par une personne** avant l'ouverture au public. Cocher = avoir vérifié, pas supposé.

## 1. Ordre des opérations (ne pas inverser)

1. **Préparation isolée** : créer une branche Neon de préproduction depuis Production. La Preview Vercel doit utiliser cette branche, jamais la connexion Production.
2. **Réconciliation des migrations** : comparer le schéma réel et la table de suivi des migrations avec les fichiers 039 à 043. L'historique du dépôt comporte un trou ancien (004–023) ; ne pas supposer que le rejeu global de `npm run db:migrate` est sûr.
3. **Répétition complète sur la branche isolée** : appliquer dans l'ordre les migrations 040, 041, 042 et 043 qui manquent réellement, vérifier les contraintes, les données historiques COD, le paiement Mobile Money et la vérification e-mail, puis exécuter les tests et le contrôle de drift.
4. **Préparation Production** : établir la liste exacte des migrations SQL à appliquer, leur ordre, le résultat attendu et le plan de retour arrière. Vérifier une sauvegarde restaurable et PITR.
5. **Fenêtre de changement Production** : appliquer uniquement le lot relu et validé, après autorisation explicite du responsable. Ne pas lancer un rejeu automatique global si le suivi des migrations et le schéma ne sont pas réconciliés.
6. **Déploiement** : déployer le commit validé qui dépend de ces migrations, puis effectuer les contrôles de santé.
7. **Paiement réel contrôlé** : seulement après disponibilité des identifiants LigdiCash live et autorisation dédiée, effectuer une transaction de faible montant, vérifier la confirmation serveur et rapprocher les écritures.
8. **Ouverture progressive** : quelques vendeurs de confiance pendant une période de surveillance, puis ouverture générale après validation.

## 2. Variables Vercel (cible Production)

Vérifier chacune dans *Vercel → Settings → Environment Variables* :

| Variable | Contrôle |
|---|---|
| `DATABASE_URL` | Pointe vers la **production** Neon (pas une branche de test) |
| `JWT_SECRET`, `CRON_SECRET`, `INTERNAL_STATUS_SECRET` | Longues valeurs aléatoires, différentes de celles de test |
| `NEXT_PUBLIC_SITE_URL` | À configurer avec l'URL HTTPS canonique réellement validée. Utiliser `https://kimoxa.com` seulement après vérification DNS et du domaine ; ne pas déduire la valeur de la seule présence d'un domaine dans Vercel |
| `PAYMENT_PROVIDER` | `ligdicash` uniquement après validation des identifiants live et du test de bout en bout ; jamais `sandbox` en Production |
| `LIGDICASH_API_KEY`, `LIGDICASH_API_TOKEN` | Identifiants API **live** fournis par LigdiCash ; tous deux requis par l'adaptateur |
| `LIGDICASH_STORE_WEBSITE_URL` | URL HTTPS publique et vérifiée de la boutique, si elle doit être déclarée séparément de l'URL de retour |

| `RESEND_API_KEY`, `EMAIL_FROM` | Domaine d'envoi **vérifié** chez Resend (SPF/DKIM) |
| `BLOB_READ_WRITE_TOKEN` | Stockage des images produits |
| `KIMOXA_KV_REST_API_URL` / `_TOKEN` (ou `UPSTASH_REDIS_REST_*`) | Rate-limit : sans Redis, les requêtes protégées sont refusées |
| `ALLOW_SANDBOX_IN_PROD`, `ALLOW_SANDBOX_SIMULATION`, `E2E_TEST_MODE`, `ALLOW_TEST_HELPERS` | **Absentes** de la cible Production |

## 3. Test de bout en bout (obligatoire)

Avec une vraie boutique de test et un petit montant (ex. 100 FCFA) :

- [ ] Inscription acheteur → e-mail de confirmation reçu → lien OK.
- [ ] Mot de passe oublié → e-mail reçu → réinitialisation OK.
- [ ] Commande → paiement Mobile Money réel → callback reçu ; le serveur appelle ensuite l'API officielle LigdiCash et confirme la transaction, le montant et la référence avant toute écriture financière. Le callback seul n'est jamais une preuve de paiement.
- [ ] E-mail de paiement reçu par l'acheteur ; notification + e-mail reçus par le vendeur.
- [ ] Le vendeur expédie, l'acheteur confirme la réception.
- [ ] Le séquestre passe `held` → `released` ; le montant vendeur = produits − 8 %.
- [ ] Retrait vendeur demandé, traité par l'admin, tracé dans `payout_attempts`.
- [ ] Une commande non payée est annulée à l'expiration et le stock est restauré.

## 4. Exploitation

- [ ] Alerte de disponibilité (UptimeRobot ou équivalent) sur `https://kimoxa.com`.
- [ ] Alertes Sentry sur les erreurs de webhook et de paiement.
- [ ] Les 4 crons Vercel sont visibles dans *Vercel → Cron Jobs* et réussissent.
- [ ] Procédure de restauration Neon testée une fois (sur une branche, pas en production).
- [ ] Un administrateur de secours existe (deuxième compte `admin`).

## 5. Juridique et contenu

- [ ] RCCM / IFU renseignés dans `app/mentions-legales/page.js`.
- [ ] CGU, CGV, retours : relues, cohérentes avec 8 % de commission et le séquestre.
- [ ] Adresse de support unique : `support@kimoxa.com`.

## 6. Limites connues au lancement

- Les retraits vendeurs sont déclenchés **manuellement** par l'admin (procédure à suivre à chaque paiement).
- CinetPay n'est pas branché ; Ligdicash est le seul prestataire.
- La réconciliation financière quotidienne (Σ ledger vs commandes vs retraits) n'est pas automatisée : prévoir un contrôle manuel hebdomadaire au début.


## 7. Sécurité des environnements avant ouverture

- [ ] **Preview isolée** : `DATABASE_URL` de Preview doit pointer vers une branche Neon de test distincte de Production. Ne jamais partager la connexion Production avec Preview.
- [x] **Protection Preview** : l'authentification Vercel est activée sur les déploiements Preview ; la Production reste publique.
- [ ] **E-mails Preview** : ne pas réutiliser la clé Resend de Production pour des tests ; utiliser un environnement de test ou désactiver l'envoi réel.
- [ ] **Paiements Preview** : ne pas appeler LigdiCash en réel depuis Preview. L'adaptateur LigdiCash ne fournit pas de sandbox publique ; ne pas simuler un compte sandbox avec de faux identifiants live. Les tests E2E utilisent uniquement le fournisseur sandbox interne, isolé et activé par variables de test.
- [ ] **URL canonique** : définir `NEXT_PUBLIC_SITE_URL` dans Vercel. Utiliser uniquement un domaine vérifié ; le domaine personnalisé `kimoxa.com` ne doit être choisi qu'après vérification DNS.
- [ ] **Plan Vercel** : passer à un plan autorisant l'usage commercial avant l'exploitation de la boutique. Le plan Hobby est réservé aux usages personnels/non commerciaux.
- [ ] **Migration e-mail** : tester `043_email_verification.sql` après les migrations 040–042 sur une branche Neon isolée, puis préparer son SQL Production dans le lot relu. Son application en Production nécessite une autorisation distincte et une fenêtre de changement.
- [ ] **Documents légaux** : renseigner RCCM et IFU uniquement à partir des pièces officielles correspondant à l'entité juridique qui exploite réellement KIMOXA.

La branche CI actuelle est volontairement préparée avec la seule migration e-mail nécessaire aux tests. Son historique contient des migrations anciennes non enregistrées et un ancien modèle de coupons avec données ; ne pas rejouer automatiquement toute la chaîne sur cette branche sans réconciliation dédiée.
