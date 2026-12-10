import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";

export async function GET(request) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  const requests = await sql`
    SELECT r.id, r.shop_id, r.vendor_id, r.change_type, r.old_value, r.new_value,
           r.reason, r.status, r.admin_note, r.created_at, r.reviewed_at,
           s.name AS shop_name, s.city AS current_city,
           u.full_name AS vendor_name, u.email AS vendor_email
    FROM shop_change_requests r
    JOIN shops s ON s.id = r.shop_id
    JOIN users u ON u.id = r.vendor_id
    ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC
    LIMIT 100
  `;
  return Response.json({ requests });
}
