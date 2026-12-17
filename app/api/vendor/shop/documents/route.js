export const runtime = "nodejs";

import { encryptPii, lastFour } from "@/lib/pii-crypto.mjs";
import { randomUUID } from "node:crypto";
import { del, put } from "@vercel/blob";
import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { inspectVerificationDocument } from "@/lib/safeImage";
import { privateMediaUploadsEnabled } from "@/lib/private-media.mjs";
import { privateDocumentsStoreId, PRIVATE_DOCUMENTS_PATH_PREFIX } from "@/lib/private-documents-storage.mjs";

const DOCUMENT_TYPES = new Set(["identity", "business_registration", "tax_registration", "activity_authorization", "other"]);
const IDENTITY_TYPES = new Set(["cni", "passeport", "permis"]);

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "vendor") return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });
  try {
    const rows = await sql`
      SELECT d.id, d.document_type, d.document_subtype,
             COALESCE(d.document_reference_last4, '') AS document_reference_suffix,
             d.content_type, d.size_bytes, d.status,
             d.uploaded_at, d.reviewed_at, d.review_note
      FROM shop_verification_documents d
      JOIN shops s ON s.id = d.shop_id
      WHERE s.vendor_id = ${user.id}
      ORDER BY d.uploaded_at DESC
    `;
    return NextResponse.json({ documents: rows }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[vendor/shop/documents] list failed:", error?.message || error);
    return NextResponse.json({ error: "Impossible de charger les justificatifs." }, { status: 500 });
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user || user.role !== "vendor") return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });
  if (!privateMediaUploadsEnabled()) {
    return NextResponse.json({ error: "Le dépôt de justificatifs privés est temporairement désactivé." }, { status: 503 });
  }
  const allowed = await rateLimit(`vendor-documents:${user.id}:${clientKey(request)}`, { limit: 6, windowMs: 60_000 });
  if (!allowed) return NextResponse.json({ error: "Trop de justificatifs envoyés. Réessayez dans une minute." }, { status: 429 });

  const storeId = privateDocumentsStoreId();
  if (!storeId) {
    return NextResponse.json({
      error: "Le stockage privé des justificatifs n'est pas encore configuré. Aucun document n'a été envoyé."
    }, { status: 503 });
  }

  try {
    const form = await request.formData();
    const file = form.get("file");
    const documentType = String(form.get("documentType") || "");
    const documentNumber = String(form.get("documentNumber") || "").trim();
    const identityType = String(form.get("identityType") || "");
    if (!DOCUMENT_TYPES.has(documentType)) {
      return NextResponse.json({ error: "Type de justificatif invalide." }, { status: 400 });
    }
    if (!file || typeof file.size !== "number") {
      return NextResponse.json({ error: "Sélectionnez un fichier image." }, { status: 400 });
    }
    if (documentType === "identity" && (!documentNumber || documentNumber.length > 100 || !IDENTITY_TYPES.has(identityType))) {
      return NextResponse.json({ error: "Le numéro de la pièce d'identité est requis." }, { status: 400 });
    }

    const inspection = await inspectVerificationDocument(file, { allowPdf: documentType !== "identity" });
    if (!inspection.ok) return NextResponse.json({ error: inspection.error }, { status: 400 });

    const [shop] = await sql`SELECT id FROM shops WHERE vendor_id = ${user.id} LIMIT 1`;
    if (!shop) return NextResponse.json({ error: "Boutique introuvable." }, { status: 404 });

    // Préparer le numéro chiffré AVANT tout téléversement externe.
    // En Preview comme en Production, l'absence de clé bloque donc l'opération sans Blob orphelin.
    const encryptedDocumentNumber = documentType === "identity" ? encryptPii(documentNumber) : null;
    const documentNumberLast4 = documentType === "identity" ? lastFour(documentNumber) : null;
    const path = `${PRIVATE_DOCUMENTS_PATH_PREFIX}shops/${shop.id}/verification/${documentType}/${randomUUID()}.${inspection.ext}`;

    let blob = null;
    try {
      blob = await put(path, file, {
        access: "private",
        contentType: inspection.type,
        storeId,
        addRandomSuffix: false,
        cacheControlMaxAge: 60,
      });

      const inserted = await sql.begin(async (tx) => {
        if (documentType === "activity_authorization") {
          await tx`
            UPDATE shops
            SET status = 'pending',
                identity_verification_status = 'pending',
                identity_profile_submitted_at = NOW(),
                identity_reviewed_at = NULL,
                identity_reviewed_by = NULL,
                identity_review_note = NULL
            WHERE id = ${shop.id}
          `;
        }
        if (documentType === "identity") {
          await tx`
            UPDATE shop_verification_documents
            SET status = 'superseded'
            WHERE shop_id = ${shop.id} AND document_type = 'identity' AND status IN ('pending', 'approved')
          `;
          await tx`
            UPDATE shops
            SET identity_verification_status = 'pending',
                identity_profile_submitted_at = NOW(),
                identity_reviewed_at = NULL,
                identity_reviewed_by = NULL,
                identity_review_note = NULL,
                status = 'pending',
                rejection_reason = NULL
            WHERE id = ${shop.id}
          `;
        }
        const [doc] = await tx`
          INSERT INTO shop_verification_documents
            (shop_id, document_type, document_subtype, document_reference,
             document_reference_last4, storage_path, content_type, size_bytes, original_filename, uploaded_by)
          VALUES
            (${shop.id}, ${documentType},
             ${documentType === "identity" ? identityType : null},
             ${encryptedDocumentNumber},
             ${documentNumberLast4},
             ${blob.pathname}, ${inspection.type}, ${file.size},
             ${String(file.name || "document").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180)}, ${user.id})
          RETURNING id, document_type, document_subtype,
            COALESCE(document_reference_last4, '') AS document_reference_suffix,
            content_type, size_bytes, status, uploaded_at
        `;
        return doc;
      });

      return NextResponse.json({ document: inserted }, { status: 201 });
    } catch (error) {
      if (blob?.pathname) {
        try {
          await del(blob.pathname, { storeId });
        } catch (cleanupError) {
          console.error("[vendor/shop/documents] Blob cleanup failed:", cleanupError?.name || "unknown");
        }
      }
      throw error;
    }
  } catch (error) {
    if (error?.code === "pii_key_missing" || error?.code === "pii_key_invalid") {
      console.error("[vendor/shop/documents] chiffrement indisponible:", error.code);
      return NextResponse.json({ error: "Enregistrement des pièces temporairement indisponible." }, { status: 503 });
    }
    console.error("[vendor/shop/documents] upload failed:", error?.message || error);
    return NextResponse.json({ error: "Impossible d'enregistrer ce justificatif." }, { status: 500 });
  }
}
