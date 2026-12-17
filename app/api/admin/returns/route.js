import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";
export async function GET(request) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;
  const requests = await sql`
    SELECT r.id, r.order_id, r.shop_id, r.buyer_id, r.request_type, r.reason, r.status,
           r.handover_notified_at, r.created_at, r.admin_notes, r.reviewed_at,
           b.full_name AS buyer_name, b.email AS buyer_email, s.name AS shop_name,
           l.payout_status, l.payout_amount, l.auto_release_at
    FROM order_return_requests r
    JOIN orders o ON o.id = r.order_id
    JOIN users b ON b.id = r.buyer_id
    JOIN shops s ON s.id = r.shop_id
    LEFT JOIN shop_commission_ledger l ON l.order_id = r.order_id AND l.shop_id = r.shop_id
    WHERE r.status IN ('submitted', 'under_review', 'accepted')
    ORDER BY CASE r.status WHEN 'submitted' THEN 0 WHEN 'under_review' THEN 1 ELSE 2 END, r.created_at ASC
    LIMIT 100
  `;
  return Response.json({ requests });
}
