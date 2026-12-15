# KIMOXA — Modèle financier (document de référence)

> Statut : RÉFÉRENCE ABSOLUE. Tout code financier doit respecter ce document.
> Dernière mise à jour : 2026-12-08 (Lot 1 — règles financières et sécurité)

## 1. Acteurs et flux d'argent

| Acteur | Rôle financier |
|---|---|
| Acheteur (buyer) | Paie le total = produits + livraison |
| Vendeur (vendor) | Reçoit le prix de ses produits MINUS commission 8 % |
| Kimoxa (plateforme) | Encaisse la commission 8 % ; supporte les frais de paiement en ligne |
| Vendeur | Assure la livraison à domicile et reçoit les frais de livraison facturés à l'acheteur |

## 2. Formule d'une commande

**Exemple** : produits 10 000 F, livraison 1 000 F (livraison assurée par le vendeur)
- Acheteur paie : 11 000 F
- Commission Kimoxa : 800 F
- Vendeur (séquestre) : 9 200 F
- Livreur : 1 000 F

## 3. Règles absolues (non négociables)

| # | Règle | Implémentation |
|---|---|---|
| R1 | Commission 8 % sur les PRODUITS uniquement (hors livraison) | Constante serveur `COMMISSION_RATE_PERCENT = 8` dans `app/api/orders/route.js` |
| R2 | Les frais de paiement en ligne (CinetPay) sont supportés par KIMOXA, jamais déduits du vendeur | À respecter à l'activation CinetPay |
| R3 | Les frais de livraison à domicile sont attribués à la boutique ; le retrait acheteur est gratuit et n'ajoute aucun frais | `shop_commission_ledger.delivery_fee_amount` et `orders.delivery_method` |
| R4 | Séquestre : l'argent du vendeur est `held` jusqu'à livraison, puis `released`, puis `paid` par l'admin | `shop_commission_ledger.payout_status` |
| R5 | Le prix payé est figé à la commande (anti-arnaque) | `order_items.price_at_purchase` |
| R6 | Un produit vendu ne peut JAMAIS être supprimé | DELETE stock/[id] → 409 + audit `delete_product_denied` |
| R7 | Toute action financière ou sensible est tracée | `security_audit_log` + `payout_attempts` (idempotence) |
| R8 | 1 vendeur = 1 boutique | Migration 003 (index unique) |
| R9 | Commande Mobile Money pending > 24 h sans paiement confirmé ni tentative fournisseur active ou ambiguë = annulée + stock restauré | Migration 049 + schedule Vercel `expire-unpaid-orders` |

| R10 | Toutes les nouvelles commandes et réservations doivent être payées en ligne avant confirmation/transmission vendeur | `payment_method = 'mobile_money'`, `payments.status = 'success'`, migration 040 |
| R11 | Aucun vendeur ne voit ni ne prépare une commande avant confirmation du prestataire | `app/api/vendor/orders/route.js` + dispatch vendeur post-webhook |
| R12 | Une tentative échouée ou ambiguë ne vaut jamais paiement encaissé | Confirmation serveur LigdiCash ou webhook signé du fournisseur + `payment_status` + `payments.status` |

### Politique de paiement en ligne obligatoire

- Les nouvelles commandes et réservations sont réglées intégralement par Mobile Money (Orange Money ou Moov Money).
- Le paiement à la livraison et les règlements en espèces au vendeur ne sont plus proposés pour les nouvelles commandes.
- La commande créée au checkout est un enregistrement temporaire en attente de paiement : le stock est réservé pendant 24 h pour permettre à l'acheteur de régler sa commande. La commande n'est ni confirmée ni transmise au vendeur avant le webhook de succès du prestataire.
- Une tentative `initiated`, une redirection, un retour navigateur ou un callback brut ne prouvent pas l'encaissement. Pour LigdiCash, seule la réponse de l'API `confirm`, appelée côté serveur avec le token enregistré à la création et après vérification de la référence et du montant, peut faire passer le paiement à `success`. Les fournisseurs à webhook signé doivent toujours faire vérifier la signature, la transaction et le montant.
- En l'absence de tentative fournisseur active ou ambiguë, une commande Mobile Money expire après 24 h et le stock est restauré. Les anciennes commandes COD sont exclues de cette expiration. Si une tentative fournisseur est `initiated`, le stock reste réservé jusqu'à un statut final confirmé : un statut LigdiCash `pending` n'est jamais assimilé à un échec.
- Les frais de livraison Kimoxa/courier des anciennes commandes sont conservés uniquement pour l'historique ; aucune nouvelle commande ne crée de reversement livreur.
- Les anciennes commandes COD sont conservées en lecture historique. Elles ne doivent pas être transformées rétroactivement en commandes payées ni être réintégrées au flux des nouvelles commandes.
- L'environnement Production ne doit pas utiliser l'endpoint de simulation Sandbox. Les simulations ne sont autorisées qu'en local ou sur une Preview Vercel de test explicitement activée.
- L'activation Production reste conditionnée à l'intégration réelle et à la vérification du prestataire de paiement et de ses clés/webhooks.

## Particularités LigdiCash

- Le callback peut arriver en `application/json` et en `application/x-www-form-urlencoded` ; les deux notifications d'un même événement doivent être traitées de manière idempotente.
- Le callback n'est jamais une preuve de paiement et n'est pas traité comme un webhook HMAC signé : KIMOXA retrouve le token enregistré à la création et appelle l'API serveur `checkout-invoice/confirm`.
- Seuls les statuts confirmés `completed` et `notcompleted` sont définitifs. `pending` reste en attente et ne doit ni être converti en échec ni autoriser une nouvelle facture à l'aveugle.
- `LIGDICASH_API_KEY` et `LIGDICASH_API_TOKEN` restent exclusivement dans les variables d'environnement serveur.

## 4. Cycle de vie de l'argent vendeur

## 5. Payouts (règles opérationnelles)

- Le parcours de demande de retrait est toujours visible dans l'espace vendeur.
- Une demande est créée uniquement si la boutique possède des ventes payées et livrées : `payments.status = 'success'`, `orders.payment_status = 'paid'` et `shop_commission_ledger.delivery_status = 'delivered'`.
- Le montant est calculé exclusivement par le serveur depuis le ledger ; tout montant envoyé par le navigateur est ignoré.
- La création réserve atomiquement les lignes concernées via `shop_commission_ledger.payout_request_id`. Une ligne ne peut appartenir qu'à une seule demande.
- Seul un ADMIN peut effectuer le transfert manuel. Il doit saisir le montant exact et une référence de transaction non réutilisée.
- Une demande n'est marquée `paid` que lorsque toutes les lignes qui lui sont rattachées sont payées.
- Les reversements automatiques et le cron correspondant sont désactivés.

## 6. Annulations & expirations

- Commande Mobile Money `pending` > 24 h sans paiement confirmé → `cancelled` automatiquement. Une tentative `initiated` ou ambiguë bloque l'expiration tant que le prestataire n'a pas donné de statut final, afin de ne pas libérer le stock alors qu'un paiement peut encore aboutir. Les anciennes commandes COD sont exclues.
- Effets : stock restauré (+ mouvement tracé), ledger non payé neutralisé, reversement de livraison dû supprimé, e-mail envoyé à l'acheteur via l'outbox avec relance en cas d'échec, audit `order_payment_expired`.
- Annulation manuelle avant paiement : mêmes effets (à implémenter si route dédiée).

## 7. Tables financières de référence

| Table | Rôle |
|---|---|
| `orders` | Total, frais livraison, méthode paiement, expiration |
| `order_items` | Lignes de commande + prix figé |
| `shop_commission_ledger` | Cœur : commission, payout, statuts held/released/paid |
| `courier_payouts` | Argent des livreurs |
| `admin_payout_transactions` | Preuve des payouts admin |
| `payout_attempts` | Idempotence anti double-paiement |
| `payments` | Tentatives de collecte Mobile Money (LigdiCash, CinetPay ou Sandbox de test) |

## 8. Contrôles de sécurité

- Réconciliation quotidienne : Σ ledger vs Σ commandes vs Σ payouts.
- Alerte si montant négatif, demande sans lignes réservées ou paiement sans ledger éligible.
- Rate-limit Redis atomique partagé entre les instances ; aucune mémoire locale de secours en production.
- Protection WAF/CDN en amont, limites de taille des requêtes et surveillance des pics de trafic.

## 9. Historique des décisions

| Date | Décision | Trace |
|---|---|---|
| 2026-08-11 | Stabilisation base + index + unification MoMo | migrations/001 |
| 2026-08-11 | Expiration 15 min des pendings | migrations/002 |
| 2026-08-11 | 1 vendeur = 1 boutique | migrations/003 |
| 2026-08-11 | Suspensions temps réel + IDOR clos + audit log | Commits sécurité |
| 2026-12-08 | Taux de commission officiel : 8 % sur les produits uniquement | Code serveur et PR de cohérence |
| 2026-12-15 | Expiration des nouvelles commandes Mobile Money après 24 h ; commandes COD historiques exclues | migration 049 + Vercel Schedules |

## 10. Définition du chiffre d'affaires dans les tableaux de bord

Les indicateurs de chiffre d'affaires ne mesurent pas les commandes créées ni les tentatives
de paiement. Ils mesurent les ventes reconnues financièrement :

- Une commande Mobile Money est comptabilisée uniquement lorsque
  `payment_status = 'paid'` et que son statut opérationnel est
  `paid`, `shipped` ou `delivered`.
- Une ancienne commande à la livraison (`cod`) n'est comptabilisée qu'après
  livraison (`delivered`). Cette exception concerne uniquement l'historique :
  les nouvelles commandes COD sont interdites.
- Une commande annulée, non payée ou une ligne de commission annulée
  (`shop_commission_ledger.status = 'voided'`) est exclue.
- Pour dater le chiffre d'affaires, les tableaux de bord utilisent
  `orders.sequestre_at`, date de confirmation du paiement, avec repli sur
  `orders.created_at` pour les commandes historiques dépourvues de cette date.
- Le CA vendeur est calculé à partir des lignes du ledger de sa boutique,
  selon les mêmes règles de paiement et d'exclusion des lignes annulées.
- Le panier moyen admin utilise le même périmètre de commandes reconnues que
  le chiffre d'affaires admin.
- Après l'application de la migration `043_email_verification.sql`, les
  nouveaux clients affichés dans les indicateurs admin sont limités aux
  acheteurs dont `users.email_verified_at` est renseigné.

Ces règles sont centralisées dans `lib/dashboard/revenue-rules.mjs` et
couvertes par `tests/dashboard-revenue-rules.test.mjs`.
