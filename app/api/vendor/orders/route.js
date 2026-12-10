import sql from "@/lib/db";
import { cancelExpiredOrders } from "@/lib/queries/cancelExpiredOrders";

// GET /api/vendor/orders
// Liste les lignes de commande concernant les produits du vendeur connecté,
// avec les infos de livraison de SA sous-commande (indépendante des autres boutiques).
export async function GET(request) {
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ error: "Non authentifié." }, { status: 401 });
  await cancelExpiredOrders();

  const items = await sql`
    SELECT oi.id AS item_id, oi.quantity, oi.price_at_purchase,
           p.name AS product_name,
           o.id AS order_id, o.shipping_address, o.phone, o.payment_method, o.payment_status, o.created_at,
           EXISTS (
             SELECT 1 FROM payments p
             WHERE p.order_id = o.id AND p.status = 'success'
           ) AS has_successful_payment,
           COALESCE(l.delivery_status, 'preparation') AS delivery_status,
           l.handover_notified_at,
           l.auto_release_at,
           l.payout_status
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    JOIN shops s ON s.id = p.shop_id
    JOIN orders o ON o.id = oi.order_id
    LEFT JOIN shop_commission_ledger l ON l.order_id = o.id AND l.shop_id = s.id
    WHERE s.vendor_id = ${userId}
      AND (
        -- Les anciennes commandes COD restent visibles pour leur traitement historique.
        -- L'API refuse désormais toute nouvelle commande COD.
        o.payment_method = 'cod'
        OR (
          o.payment_method = 'mobile_money'
          AND o.payment_status = 'paid'
          AND o.status <> 'cancelled'
          AND EXISTS (
            SELECT 1 FROM payments p
            WHERE p.order_id = o.id AND p.status = 'success'
          )
        )
      )
    ORDER BY o.created_at DESC
  `;

  return Response.json({ items });
}
