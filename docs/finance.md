# KIMOXA — Modèle financier (document de référence)

> Statut : RÉFÉRENCE ABSOLUE. Tout code financier doit respecter ce document.
> Dernière mise à jour : 2026-12-08 (paiement en ligne obligatoire)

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
| R9 | Une nouvelle commande est créée uniquement en Mobile Money ; aucun paiement à la livraison | API `/api/orders`, migration 040 et interface panier |
| R10 | Une commande n’est transmise au vendeur qu’après `payments.status = success` et `orders.payment_status = paid` | Webhook fournisseur + notification vendeur post-confirmation |
| R11 | Nouvelle commande : fenêtre technique de paiement de 15 min ; sans tentative active et sans paiement confirmé, la commande expire et le stock est restitué. Une tentative `initiated` reste bloquée pour vérification. | `expires_at`, `cancelExpiredOrders.js`, `expire-orders` |

## 4. Encaissement obligatoire avant préparation

- Toute nouvelle commande et toute réservation payante doivent être réglées en ligne par Mobile Money avant d'être transmises au vendeur.
- Le retour du navigateur ou la présence d'un paramètre `paid` dans l'URL ne prouve jamais le paiement. Seul le webhook fournisseur signé, avec montant et transaction vérifiés, fait passer `payments.status` à `success` et `orders.payment_status` à `paid`.
- Les vendeurs ne reçoivent la commande qu'après cette confirmation.
- Les anciennes commandes COD restent en historique uniquement ; aucun nouveau COD n'est accepté.
- Les paiements confirmés restent séquestrés : le vendeur n'est pas payé automatiquement au moment de l'encaissement.

## 5. Cycle de vie de l'argent vendeur

## 6. Payouts (règles opérationnelles)

- Le parcours de demande de retrait est toujours visible dans l'espace vendeur.
- Une demande est créée uniquement si la boutique possède des ventes payées et livrées : `payments.status = 'success'`, `orders.payment_status = 'paid'` et `shop_commission_ledger.delivery_status = 'delivered'`.
- Le montant est calculé exclusivement par le serveur depuis le ledger ; tout montant envoyé par le navigateur est ignoré.
- La création réserve atomiquement les lignes concernées via `shop_commission_ledger.payout_request_id`. Une ligne ne peut appartenir qu'à une seule demande.
- Seul un ADMIN peut effectuer le transfert manuel. Il doit saisir le montant exact et une référence de transaction non réutilisée.
- Une demande n'est marquée `paid` que lorsque toutes les lignes qui lui sont rattachées sont payées.
- Les reversements automatiques et le cron correspondant sont désactivés.

## 7. Annulations & expirations

- Nouvelles commandes : expiration après 15 minutes si aucune tentative Mobile Money n'est active et aucun paiement n'est confirmé.
- Anciennes commandes sans `expires_at` : délai de secours historique de 24 heures.
- Une tentative `initiated` n'est pas libérée automatiquement : elle doit recevoir un statut final du prestataire ou être examinée manuellement.
- Effets d'une expiration sûre : stock restauré (+ mouvement tracé), ledger annulé, versement livreur dû supprimé et événement d'audit enregistré. Aucun vendeur n'est notifié pour une commande jamais payée.
- Annulation manuelle avant paiement : mêmes effets (à implémenter si route dédiée).

## 8. Tables financières de référence

| Table | Rôle |
|---|---|
| `orders` | Total, frais livraison, méthode paiement, expiration |
| `order_items` | Lignes de commande + prix figé |
| `shop_commission_ledger` | Cœur : commission, payout, statuts held/released/paid |
| `courier_payouts` | Argent des livreurs |
| `admin_payout_transactions` | Preuve des payouts admin |
| `payout_attempts` | Idempotence anti double-paiement |
| `payments` | Collecte CinetPay (Phase 3C) |

## 9. Contrôles de sécurité

- Réconciliation quotidienne : Σ ledger vs Σ commandes vs Σ payouts.
- Alerte si montant négatif, demande sans lignes réservées ou paiement sans ledger éligible.
- Rate-limit Redis atomique partagé entre les instances ; aucune mémoire locale de secours en production.
- Protection WAF/CDN en amont, limites de taille des requêtes et surveillance des pics de trafic.

## 10. Historique des décisions

| Date | Décision | Trace |
|---|---|---|
| 2026-08-11 | Stabilisation base + index + unification MoMo | migrations/001 |
| 2026-08-11 | Expiration 24 h des pendings | migrations/002 |
| 2026-08-11 | 1 vendeur = 1 boutique | migrations/003 |
| 2026-08-11 | Suspensions temps réel + IDOR clos + audit log | Commits sécurité |
