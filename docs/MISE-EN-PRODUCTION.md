# Kimoxa — Mise en production (liste de contrôle)

> Kimoxa détient de l'argent de tiers (acheteurs et vendeurs). Chaque case doit être cochée **par une personne** avant l'ouverture au public. Cocher = avoir vérifié, pas supposé.

## 1. Ordre des opérations (ne pas inverser)

1. **Sauvegarde Neon** : créer une branche de sauvegarde de la production et noter l'heure. Vérifier que la restauration à un instant donné (PITR) est active sur le plan Neon.
2. **Migrations** sur la production, depuis une machine avec `DATABASE_URL` de production : `npm run db:migrate`, puis `node tests/cases/05-migration-drift.mjs` (doit afficher `[PASS]`).
   - Les migrations sont idempotentes et appliquées dans l'ordre numérique.
   - **Toujours appliquer les migrations AVANT de déployer le code qui en dépend.**
3. **Variables d'environnement** (section 2).
4. **Déploiement** de `main` sur Vercel (Production).
5. **Test de bout en bout avec un vrai paiement** (section 3).
6. **Ouverture progressive** : quelques vendeurs de confiance pendant 1 à 2 semaines, puis ouverture générale.

## 2. Variables Vercel (cible Production)

Vérifier chacune dans *Vercel → Settings → Environment Variables* :

| Variable | Contrôle |
|---|---|
| `DATABASE_URL` | Pointe vers la **production** Neon (pas une branche de test) |
| `JWT_SECRET`, `CRON_SECRET`, `INTERNAL_STATUS_SECRET` | Longues valeurs aléatoires, différentes de celles de test |
| `NEXT_PUBLIC_SITE_URL` | URL canonique réellement vérifiée ; actuellement `https://fasoshop-xi.vercel.app`. Passer à `https://kimoxa.com` seulement après vérification DNS |
| `PAYMENT_PROVIDER` | `ligdicash` (jamais `sandbox`) |
| `LIGDICASH_API_KEY`, `LIGDICASH_API_USER`, `LIGDICASH_WEBHOOK_SECRET` | Clés **live** ; `LIGDICASH_MODE=live` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Domaine d'envoi **vérifié** chez Resend (SPF/DKIM) |
| `BLOB_READ_WRITE_TOKEN` | Stockage des images produits |
| `KIMOXA_KV_REST_API_URL` / `_TOKEN` (ou `UPSTASH_REDIS_REST_*`) | Rate-limit : sans Redis, les requêtes protégées sont refusées |
| `ALLOW_SANDBOX_IN_PROD`, `ALLOW_SANDBOX_SIMULATION`, `E2E_TEST_MODE`, `ALLOW_TEST_HELPERS` | **Absentes** de la cible Production |

## 3. Test de bout en bout (obligatoire)

Avec une vraie boutique de test et un petit montant (ex. 100 FCFA) :

- [ ] Inscription acheteur → e-mail de confirmation reçu → lien OK.
- [ ] Mot de passe oublié → e-mail reçu → réinitialisation OK.
- [ ] Commande → paiement Mobile Money réel → webhook reçu (statut `success` dans `payments`).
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
- [ ] **Paiements Preview** : utiliser le mode test et des identifiants de test ; aucune transaction réelle depuis Preview.
- [ ] **URL canonique** : définir `NEXT_PUBLIC_SITE_URL` dans Vercel. Utiliser uniquement un domaine vérifié ; le domaine personnalisé `kimoxa.com` ne doit être choisi qu'après vérification DNS.
- [ ] **Plan Vercel** : passer à un plan autorisant l'usage commercial avant l'exploitation de la boutique. Le plan Hobby est réservé aux usages personnels/non commerciaux.
- [ ] **Migration e-mail** : appliquer `043_email_verification.sql` après 040–042 sur une branche de test, puis Production lors de la fenêtre de mise en service.
- [ ] **Documents légaux** : renseigner RCCM et IFU uniquement à partir des pièces officielles correspondant à l'entité juridique qui exploite réellement KIMOXA.

La branche CI actuelle est volontairement préparée avec la seule migration e-mail nécessaire aux tests. Son historique contient des migrations anciennes non enregistrées et un ancien modèle de coupons avec données ; ne pas rejouer automatiquement toute la chaîne sur cette branche sans réconciliation dédiée.
