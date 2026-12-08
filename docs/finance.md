# KIMOXA — Modèle financier (document de référence)

> Statut : RÉFÉRENCE ABSOLUE. Tout code financier doit respecter ce document.
> Dernière mise à jour : 2026-12-08 (Lot 1 — règles financières et sécurité)

## 1. Acteurs et flux d'argent

| Acteur | Rôle financier |
|---|---|
| Acheteur (buyer) | Paie le total = produits + livraison |
| Vendeur (vendor) | Reçoit le prix de ses produits MINUS commission 8 % |
| Kimoxa (plateforme) | Encaisse la commission 8 % ; supporte les frais de paiement en ligne |
| Livreur | Reçoit 100 % des frais de livraison quand il livre |

## 2. Formule d'une commande

**Exemple** : produits 10 000 F, livraison 1 000 F (livreur Kimoxa)
- Acheteur paie : 11 000 F
- Commission Kimoxa : 800 F
- Vendeur (séquestre) : 9 200 F
- Livreur : 1 000 F

## 3. Règles absolues (non négociables)

| # | Règle | Implémentation |
|---|---|---|
| R1 | Commission 8 % sur les PRODUITS uniquement (hors livraison) | Constante serveur `COMMISSION_RATE_PERCENT = 8` dans `app/api/orders/route.js` |
| R2 | Les frais de paiement en ligne (CinetPay) sont supportés par KIMOXA, jamais déduits du vendeur | À respecter à l'activation CinetPay |
| R3 | Frais de livraison : 100 % attribués à la personne qui livre, calculés par boutique | `shops.delivers_own_orders`, `courier_payouts.shop_id` et `orders.fulfilled_by` (résumé) |
| R4 | Séquestre : l'argent du vendeur est `held` jusqu'à livraison, puis `released`, puis `paid` par l'admin | `shop_commission_ledger.payout_status` |
| R5 | Le prix payé est figé à la commande (anti-arnaque) | `order_items.price_at_purchase` |
| R6 | Un produit vendu ne peut JAMAIS être supprimé | DELETE stock/[id] → 409 + audit `delete_product_denied` |
| R7 | Toute action financière ou sensible est tracée | `security_audit_log` + `payout_attempts` (idempotence) |
| R8 | 1 vendeur = 1 boutique | Migration 003 (index unique) |
| R9 | Commande pending non confirmée sous 15 min = annulée + stock restauré + vendeur notifié | Migration 002 + `cancelExpiredOrders.js` |

| R10 | Toutes les nouvelles commandes et réservations doivent être payées en ligne avant confirmation/transmission vendeur | `payment_method = 'mobile_money'`, `payments.status = 'success'`, migration 040 |
| R11 | Aucun vendeur ne voit ni ne prépare une commande avant confirmation du prestataire | `app/api/vendor/orders/route.js` + dispatch vendeur post-webhook |
| R12 | Une tentative de paiement échouée ou ambiguë ne vaut jamais paiement encaissé | Webhook signé + `payment_status` + `payments.status` |

### Politique de paiement en ligne obligatoire

- Les nouvelles commandes et réservations sont réglées intégralement par Mobile Money (Orange Money ou Moov Money).
- Le paiement à la livraison et les règlements en espèces au vendeur ne sont plus proposés pour les nouvelles commandes.
- La commande créée au checkout est un enregistrement temporaire en attente de paiement : le stock est réservé pendant 15 min pour éviter la survente, mais la commande n'est ni confirmée ni transmise au vendeur avant le webhook de succès du prestataire.
- Une tentative `initiated`, une redirection vers le prestataire ou une réponse de navigateur ne prouvent pas l'encaissement. Seul un webhook signé, avec transaction et montant vérifiés, peut faire passer le paiement à `success` et la commande à `payment_status = 'paid'`.
- En cas d'absence de paiement confirmé sous 15 min, la commande expire et le stock est restauré.
- Les anciennes commandes COD sont conservées en lecture historique. Elles ne doivent pas être transformées rétroactivement en commandes payées ni être réintégrées au flux des nouvelles commandes.
- L'environnement Production ne doit pas utiliser l'endpoint de simulation Sandbox. Les simulations ne sont autorisées qu'en local ou sur une Preview Vercel de test explicitement activée.
- L'activation Production reste conditionnée à l'intégration réelle et à la vérification du prestataire de paiement et de ses clés/webhooks.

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

- Commande `pending` > 15 min → `cancelled` automatique.
- Effets : stock restauré (+ mouvement tracé), ledger et courier_payouts supprimés, email vendeur, audit `order_expired`.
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
| `payments` | Collecte CinetPay (Phase 3C) |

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
