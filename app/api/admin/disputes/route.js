import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";

export async function GET(request) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  const disputes = await sql`
    SELECT d.id, d.order_id, d.shop_id, d.buyer_id, d.reason, d.status,
           d.admin_notes, d.created_at, d.reviewed_at,
           o.total AS order_total, o.payment_status, o.dispute_open,
           b.full_name AS buyer_name, b.email AS buyer_email,
           s.name AS shop_name, l.payout_status, l.payout_amount,
           l.auto_release_at
    FROM order_disputes d
    JOIN orders o ON o.id = d.order_id
    JOIN users b ON b.id = d.buyer_id
    JOIN shops s ON s.id = d.shop_id
    LEFT JOIN shop_commission_ledger l
      ON l.order_id = d.order_id AND l.shop_id = d.shop_id
    WHERE d.status IN ('open', 'under_review', 'refund_pending')
    ORDER BY
      CASE d.status WHEN 'open' THEN 0 WHEN 'under_review' THEN 1 ELSE 2 END,
      d.created_at ASC
    LIMIT 100
  `;

  return Response.json({ disputes });
}
