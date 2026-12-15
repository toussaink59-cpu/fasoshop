import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";

export async function GET(request, { params }) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;
  const { id } = await params;
  try {
    const [shop] = await sql`
      SELECT id, id_document_url
      FROM shops WHERE id = ${id}
    `;
    if (!shop) return Response.json({ error: "Boutique introuvable." }, { status: 404 });

    const documents = await sql`
      SELECT id, document_type, content_type, size_bytes, status, uploaded_at, reviewed_at, review_note
      FROM shop_verification_documents
      WHERE shop_id = ${id}
      ORDER BY uploaded_at DESC
    `;
    const hasNewIdentityDocument = documents.some((document) => document.document_type === "identity");
    if (!hasNewIdentityDocument && shop.id_document_url) {
      documents.unshift({
        id: "legacy",
        document_type: "identity",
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
