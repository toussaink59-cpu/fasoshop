import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";
import { parsePagination, buildPaginationMeta } from "@/lib/pagination";

// GET /api/admin/shops
// Liste toutes les boutiques avec pagination.
// Query params : ?page=1&limit=25
export async function GET(request) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  // P2-13 : pagination
  const { page, limit, offset } = parsePagination(request);

  const shops = await sql`
    SELECT s.id, s.name, s.status,
           COALESCE(
             (SELECT d.document_subtype FROM shop_verification_documents d
              WHERE d.shop_id = s.id AND d.document_type = 'identity'
                AND d.status IN ('pending', 'approved')
              ORDER BY d.uploaded_at DESC LIMIT 1),
             s.id_document_type
           ) AS id_document_type,
           COALESCE(
             (SELECT RIGHT(COALESCE(d.document_reference, ''), 4) FROM shop_verification_documents d
              WHERE d.shop_id = s.id AND d.document_type = 'identity'
                AND d.status IN ('pending', 'approved')
              ORDER BY d.uploaded_at DESC LIMIT 1),
             RIGHT(COALESCE(s.id_document_number, ''), 4)
           ) AS id_document_number_suffix,
           (s.id_document_url IS NOT NULL OR EXISTS (
             SELECT 1 FROM shop_verification_documents d
             WHERE d.shop_id = s.id AND d.document_type = 'identity'
               AND d.status IN ('pending', 'approved')
           )) AS has_id_document,
           s.rejection_reason, s.verified_at, s.city,
           s.legal_entity_type, s.activity_nature, s.activity_description,
           s.business_name, s.business_address, s.is_regulated_activity,
           s.regulated_activity_details, s.rccm_number, s.ifu_number,
           s.professional_authorization_type, s.professional_authorization_number,
           s.professional_authorization_expires_at, s.identity_verification_status,
           s.identity_profile_submitted_at, s.identity_reviewed_at, s.identity_review_note,
           s.public_seller_information_acknowledged, s.public_seller_information_acknowledged_at,
           u.full_name AS vendor_name, u.email AS vendor_email, u.phone AS vendor_phone,
           COUNT(p.id) AS product_count,
           COALESCE(SUM(p.stock_quantity), 0) AS total_stock
    FROM shops s
    JOIN users u ON u.id = s.vendor_id
    LEFT JOIN products p ON p.shop_id = s.id
    GROUP BY s.id, s.name, s.status, s.id_document_type, s.id_document_number,
             s.id_document_url, s.rejection_reason, s.verified_at, s.city,
             s.legal_entity_type, s.activity_nature, s.activity_description,
             s.business_name, s.business_address, s.is_regulated_activity,
             s.regulated_activity_details, s.rccm_number, s.ifu_number,
             s.professional_authorization_type, s.professional_authorization_number,
             s.professional_authorization_expires_at, s.identity_verification_status,
             s.identity_profile_submitted_at, s.identity_reviewed_at, s.identity_review_note,
             s.public_seller_information_acknowledged, s.public_seller_information_acknowledged_at,
             u.full_name, u.email, u.phone
    ORDER BY
      CASE s.status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 WHEN 'active' THEN 2 ELSE 3 END,
      s.name
    LIMIT ${limit} OFFSET ${offset}
  `;

  const [{ count }] = await sql`SELECT COUNT(*)::int AS count FROM shops`;

  // P2-13 : compteurs par statut pour les cartes stats du front
  const statusRows = await sql`SELECT status, COUNT(*)::int AS count FROM shops GROUP BY status`;
  const statusCounts = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.count)]));

  return Response.json({
    shops,
    statusCounts,
    pagination: buildPaginationMeta(page, limit, Number(count)),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
