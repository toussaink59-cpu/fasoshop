import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";

export async function GET(request, { params }) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;
  const { id } = await params;
  try {
    const [shop] = await sql`
      SELECT id, id_document_url, id_document_type,
             COALESCE(id_document_number_last4, '') AS document_reference_suffix
      FROM shops WHERE id = ${id}
    `;
    if (!shop) return Response.json({ error: "Boutique introuvable." }, { status: 404 });

    const rows = await sql`
      SELECT id, document_type, document_subtype, document_reference_last4,
             storage_path, content_type, size_bytes, status, uploaded_at, reviewed_at, review_note
      FROM shop_verification_documents
      WHERE shop_id = ${id}
      ORDER BY uploaded_at DESC
    `;

    const legacyPath = typeof shop.id_document_url === "string" && shop.id_document_url.startsWith("private:")
      ? shop.id_document_url.slice("private:".length)
      : null;
    const legacyAlreadyRegistered = legacyPath
      ? rows.some((document) => document.storage_path === legacyPath)
      : false;

    const documents = rows.map((document) => ({
      id: document.id,
      document_type: document.document_type,
      identity_type: document.document_subtype,
      document_reference_suffix: document.document_reference_last4
        ? String(document.document_reference_last4)
        : null,
      content_type: document.content_type,
      size_bytes: document.size_bytes,
      status: document.status,
      uploaded_at: document.uploaded_at,
      reviewed_at: document.reviewed_at,
      review_note: document.review_note,
    }));

    // Affiche toujours l'ancien dossier historique lorsqu'il existe,
    // même si de nouveaux justificatifs ont été déposés depuis.
    if (shop.id_document_url && !legacyAlreadyRegistered) {
      documents.unshift({
        id: "legacy",
        document_type: "identity",
        identity_type: shop.id_document_type,
        document_reference_suffix: shop.document_reference_suffix,
        content_type: "image/jpeg",
        size_bytes: null,
        status: "legacy",
        uploaded_at: null,
        reviewed_at: null,
        review_note: null
      });
    }
    return Response.json({ documents }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[admin/shop/documents] list failed:", error?.message || error);
    return Response.json({ error: "Impossible de charger les justificatifs." }, { status: 500 });
  }
}
