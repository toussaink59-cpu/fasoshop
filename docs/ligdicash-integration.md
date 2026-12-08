# KIMOXA — Runbook d'intégration LigdiCash

> État au 8 décembre 2026 : intégration de code en cours sur la PR #33. Les clés du compte d'intégration temporaire ne sont pas encore disponibles. Aucune clé réelle n'est enregistrée dans le dépôt et aucune migration 040/041/042 n'a été appliquée à la branche Neon Production. Les trois migrations ont été appliquées uniquement à une branche Neon de test dédiée.

## 1. Portée actuelle

KIMOXA utilise le payin LigdiCash avec redirection hébergée. Le backend crée la facture, conserve le token de confirmation, puis redirige l'acheteur vers la page LigdiCash.

La notification callback n'est jamais une preuve de paiement. Le backend retrouve la transaction avec `custom_data.transaction_id`, puis appelle l'endpoint `checkout-invoice/confirm` avec le token enregistré à la création. Seul le statut confirmé et le montant vérifié peuvent valider la commande.

Les reversements vendeurs restent manuels. Aucun payout automatique n'est activé par cette intégration.

## 2. Identifiants LigdiCash

Deux variables serveur distinctes sont nécessaires :

- `LIGDICASH_API_KEY`
- `LIGDICASH_API_TOKEN`

Ne jamais les placer dans du code navigateur, une réponse d'API destinée au navigateur, un fichier commité ou un journal.

**LigdiCash ne fournit pas de sandbox publique séparée.** L'équipe technique remet un compte d'intégration temporaire réel pour les essais, puis active le projet API de Production après les tests de fin d'intégration et la validation formelle. Il faut donc confirmer que les identifiants reçus sont bien ceux du compte d'intégration temporaire, et non des identifiants destinés à la Production.

Références officielles :
- [Protocole d'intégration](https://developers.ligdicash.com/essentials/protocole-integration)
- [Quickstart](https://developers.ligdicash.com/essentials/quickstart)
- [Checklist de mise en production](https://developers.ligdicash.com/guides/checklist-production)

## 3. Configuration de la Preview

Sur l'environnement Vercel Preview uniquement, configurer :

- `PAYMENT_PROVIDER=ligdicash`
- `LIGDICASH_API_KEY` et `LIGDICASH_API_TOKEN` avec les identifiants temporaires d'intégration
- `APP_BASE_URL`, `NEXT_PUBLIC_APP_URL` et `NEXT_PUBLIC_SITE_URL` vers le même domaine HTTPS de Preview
- `LIGDICASH_STORE_WEBSITE_URL` vers le domaine HTTPS KIMOXA de Preview (ou laisser la valeur par défaut basée sur l'origine du retour)

L'URL callback générée par l'application est :

`https://<preview-domain>/api/payments/ligdicash/webhook`

Elle doit être accessible publiquement depuis Internet. Les clés restent exclusivement côté serveur.

Ne pas modifier les variables Production pendant les essais. Le simulateur KIMOXA Sandbox n'est pas le simulateur LigdiCash et ne doit jamais être présenté comme preuve du fonctionnement réel de LigdiCash.

## 4. Scénarios de validation obligatoires

À exécuter avec le compte d'intégration temporaire et les opérateurs activés par LigdiCash :

1. **Paiement accepté** : la facture est créée, le navigateur est redirigé vers LigdiCash et le token est enregistré avant le retour de l'API KIMOXA.
2. **Paiement réussi** : l'API `confirm` retourne `completed`; la ligne `payments` passe à `success`, la commande passe à `payment_status = 'paid'`, le séquestre est créé et le vendeur voit la commande.
3. **Paiement annulé/refusé** : `confirm` retourne `notcompleted`; aucun paiement n'est marqué réussi, aucune expédition n'est possible, le stock n'est libéré qu'après confirmation de l'échec et expiration/annulation de la commande.
4. **Transaction pending** : le statut reste en attente; il ne devient jamais automatiquement un échec et aucune seconde facture n'est lancée à l'aveugle.
5. **Callback doublé** : envoyer/recevoir les formats `application/json` et `application/x-www-form-urlencoded` pour la même transaction; la logique métier ne doit être appliquée qu'une fois.
6. **Payload falsifié** : un callback annonçant `completed` mais non confirmé par l'API ne doit jamais payer la commande.
7. **Montant incohérent ou transaction inconnue** : aucune activation automatique; audit/revue manuelle.
8. **Sponsoring** : valider également un paiement de pack accepté, refusé et doublé; le produit ne devient sponsorisé qu'après confirmation serveur.

Après chaque test, vérifier en base `payments.status`, `orders.payment_status`, `orders.status`, `shop_commission_ledger` et `security_audit_log`. Vérifier aussi que le vendeur ne voit et ne prépare jamais une commande non confirmée.

## 5. Réconciliation périodique des paiements pending

La route `/api/cron/reconcile-ligdicash` est ajoutée pour rattraper les notifications absentes ou tardives. Elle appelle le même endpoint webhook que le callback public : elle ne modifie jamais directement le statut financier et réutilise le token stocké côté serveur.

Cadence progressive :
- première vérification après 2 minutes ;
- toutes les 5 minutes pendant la première heure ;
- toutes les 30 minutes jusqu'à 24 heures ;
- une fois par jour ensuite, tant que la transaction reste ouverte.

Un statut `pending` reste en attente sans limite arbitraire et peut encore être confirmé par un callback ultérieur. Aucune nouvelle facture n'est créée automatiquement. Une transaction qui reste irrésolue au-delà de plusieurs jours nécessite une revue support ; elle n'est pas déclarée échouée par simple expiration locale.

Le planificateur Vercel Schedules est configuré toutes les 15 minutes avec 15 minutes de jitter sur l'équipe Hobby. Il est protégé par `CRON_SECRET` et reste inactif tant que `PAYMENT_PROVIDER` n'est pas `ligdicash`. Sa fréquence réelle est moins précise qu'un plan Pro ; ce mécanisme est un filet de rattrapage, pas un remplacement du callback fournisseur.

La migration 042 a été appliquée et vérifiée sur la branche Neon de test `online-payment-trigger-test-20261208` : les 4 colonnes et les 2 index attendus sont présents, les 4 anciennes commandes COD sont conservées et la branche Production reste inchangée. Le code et les tests simulés de l'API sont validés par CI ; la validation réelle du callback, de `confirm` et du cron attend encore le compte temporaire LigdiCash et un déploiement Preview correspondant au commit testé.

## 6. Hébergement Vercel avant lancement commercial

Le projet KIMOXA est actuellement rattaché à l'équipe Vercel `NexSkill Group`, dont le plan connecté est Hobby. Les conditions officielles Vercel réservent Hobby à un usage personnel et non commercial. Comme KIMOXA est une marketplace e-commerce destinée à traiter des commandes commerciales, le passage à un plan Pro ou Enterprise doit être prévu avant le lancement commercial en Production.

La réconciliation programmée utilise Vercel Schedules sur Hobby à titre de filet de rattrapage ; ce choix ne vaut pas validation du plan Hobby pour l'exploitation commerciale du site.

Référence : [Vercel Terms of Service — Hobby Plan](https://vercel.com/legal/terms).

## 7. Conditions du passage en Production

Ne pas activer les paiements réels tant que tous les points suivants ne sont pas vrais :

- La CI GitHub est entièrement verte et un déploiement Preview correspondant exactement au dernier SHA est disponible.
- Les scénarios de la section 4 sont validés avec le compte d'intégration temporaire.
- Le mécanisme de réconciliation `pending` de la section 5 est implémenté et testé.
- LigdiCash a validé les essais de fin d'intégration et fourni l'approbation/PV correspondant.
- Les clés de Production sont disponibles et configurées exclusivement dans l'environnement Vercel Production.
- `PAYMENT_PROVIDER=ligdicash` est activé en Production au même moment que les clés de Production.

Après validation, appliquer les migrations 040, 041 et 042 à Neon Production, puis vérifier le schéma, les triggers et les données historiques. Les quatre anciennes commandes COD doivent rester présentes et conservées comme historique; le défaut de paiement doit être `mobile_money`; les colonnes `provider_token` doivent être présentes. Faire ensuite un contrôle de cohérence entre le schéma Production, la branche de validation et le schéma versionné `db/schema.sql`.

Aucune migration Production ne doit être exécutée avant l'autorisation explicite de lancement et la réussite de tous les tests ci-dessus.
