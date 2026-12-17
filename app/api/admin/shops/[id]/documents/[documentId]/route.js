export const runtime = "nodejs";

import { get } from "@vercel/blob";
import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";
import { clientKey } from "@/lib/rate-limit";
import { privateDocumentsReadOptions } from "@/lib/private-documents-storage.mjs";
import { sameOrigin } from "@/lib/csrf";
import { getCurrentUser } from "@/lib/session";

export async function GET(request, { params }) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;
  const { id, documentId } = await params;

  try {
    let pathname = null;
    let contentType = "application/octet-stream";
    let legacyDataUrl = null;
    let isLegacyDocument = false;

    if (documentId === "legacy") {
      isLegacyDocument = true;
      const [shop] = await sql`SELECT id_document_url FROM shops WHERE id = ${id}`;
      if (!shop?.id_document_url) return new Response("Not found", { status: 404 });
      if (shop.id_document_url.startsWith("data:image/")) {
        legacyDataUrl = shop.id_document_url;
      } else if (shop.id_document_url.startsWith("private:")) {
        pathname = shop.id_document_url.slice("private:".length);
      } else {
        return new Response("Not found", { status: 404 });
      }
    } else {
      const [document] = await sql`
        SELECT storage_path, content_type
        FROM shop_verification_documents
        WHERE id = ${documentId} AND shop_id = ${id}
      `;
      if (!document) return new Response("Not found", { status: 404 });
      pathname = document.storage_path;
      contentType = document.content_type;
    }

    // Traçabilité : toute ouverture d'une pièce d'identité ou d'un justificatif est
    // journalisée (qui, quoi, quand, d'où). Sans trace, la pièce n'est pas servie.
    const adminId = Number(request.headers.get("x-user-id"));
    const shopId = Number(id);
    await sql`
      INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address, user_agent)
      VALUES (${Number.isSafeInteger(adminId) ? adminId : null}, 'verification_document_viewed',
              'shop_verification_document',
              ${isLegacyDocument ? shopId : Number(documentId)},
              ${clientKey(request)},
              ${String(request.headers.get("user-agent") || "").slice(0, 300)})
    `;

    if (legacyDataUrl) {
      const match = legacyDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return new Response("Unsupported legacy document", { status: 415 });
      const bytes = Buffer.from(match[2], "base64");
      return new Response(bytes, {
        headers: {
          "Content-Type": match[1],
          "Content-Length": String(bytes.byteLength),
          "Content-Disposition": "inline",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        },
      });
    }

    const storageOptions = privateDocumentsReadOptions(pathname);
    if (!storageOptions) return Response.json({ error: "Stockage privé non configuré." }, { status: 503 });
    const result = await get(pathname, { access: "private", ...storageOptions, useCache: false });
    if (!result || result.statusCode !== 200) return new Response("Not found", { status: 404 });
    const actualContentType = result.blob.contentType;
    const allowedContentTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowedContentTypes.includes(actualContentType)) {
      return new Response("Type de justificatif non autorisé.", { status: 415 });
    }
    if (!isLegacyDocument && actualContentType !== contentType) {
      return new Response("Le type du fichier ne correspond pas à ses métadonnées.", { status: 415 });
    }
    return new Response(result.stream, {
      headers: {
        "Content-Type": actualContentType,
        "Content-Disposition": actualContentType === "application/pdf" ? "attachment" : "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    console.error("[admin/shop/document] delivery failed:", error?.message || error);
    return new Response("Impossible d'ouvrir ce document.", { status: 500 });
  }
}


/**
 * PATCH /api/admin/shops/:id/documents/:documentId
 * L'examen d'un justificatif est indépendant de l'approbation de la boutique.
 * L'identité approuvée active le KYC ; l'autorisation approuvée satisfait le
 * contrôle spécifique aux activités réglementées.
 */
export async function PATCH(request, { params }) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });

  const admin = await getCurrentUser();
  if (!admin || admin.role !== "admin") {
    return Response.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const { id, documentId } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Requête invalide." }, { status: 400 });
  }

  const status = body?.status;
  const reviewNote = typeof body?.reviewNote === "string" ? body.reviewNote.trim().slice(0, 500) : "";
  if (!["approved", "rejected"].includes(status)) {
    return Response.json({ error: "Décision de vérification invalide." }, { status: 400 });
  }
  if (status === "rejected" && reviewNote.length < 5) {
    return Response.json({ error: "Un motif d'au moins 5 caractères est requis pour refuser un justificatif." }, { status: 400 });
  }

  try {
    const result = await sql.begin(async (tx) => {
      const [shop] = await tx`
        SELECT id, id_document_url
        FROM shops
        WHERE id = ${id}
        FOR UPDATE
      `;
      if (!shop) throw Object.assign(new Error("Boutique introuvable."), { code: "shop_missing" });

      if (documentId === "legacy") {
        if (!shop.id_document_url) {
          throw Object.assign(new Error("Ancien justificatif introuvable."), { code: "document_missing" });
        }
        const identityStatus = status === "approved" ? "verified" : "rejected";
        await tx`
          UPDATE shops
          SET identity_verification_status = ${identityStatus},
              identity_reviewed_at = NOW(),
              identity_reviewed_by = ${admin.id},
              identity_review_note = ${status === "rejected" ? reviewNote : null}
          WHERE id = ${id}
        `;
        await tx`
          INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address, user_agent)
          VALUES (${admin.id}, ${status === "approved" ? "identity_verification_approved" : "identity_verification_rejected"},
                  'shop', ${Number(id)}, ${clientKey(request)},
                  ${String(request.headers.get("user-agent") || "").slice(0, 300)})
        `;
        return {
          document: { id: "legacy", document_type: "identity", status },
          identityVerificationStatus: identityStatus,
        };
      }

      const numericDocumentId = Number(documentId);
      if (!Number.isSafeInteger(numericDocumentId) || numericDocumentId <= 0) {
        throw Object.assign(new Error("Justificatif introuvable."), { code: "document_missing" });
      }
      const [document] = await tx`
        SELECT id, document_type, status
        FROM shop_verification_documents
        WHERE id = ${numericDocumentId} AND shop_id = ${id}
        FOR UPDATE
      `;
      if (!document) throw Object.assign(new Error("Justificatif introuvable."), { code: "document_missing" });
      if (document.status !== "pending") {
        throw Object.assign(new Error("Ce justificatif a déjà été examiné ou remplacé."), { code: "already_reviewed" });
      }

      const [updatedDocument] = await tx`
        UPDATE shop_verification_documents
        SET status = ${status},
            reviewed_by = ${admin.id},
            reviewed_at = NOW(),
            review_note = ${status === "rejected" ? reviewNote : null}
        WHERE id = ${numericDocumentId} AND shop_id = ${id}
        RETURNING id, document_type, status, reviewed_at, review_note
      `;

      let identityVerificationStatus = null;
      if (document.document_type === "identity") {
        identityVerificationStatus = status === "approved" ? "verified" : "rejected";
        await tx`
          UPDATE shops
          SET identity_verification_status = ${identityVerificationStatus},
              identity_reviewed_at = NOW(),
              identity_reviewed_by = ${admin.id},
              identity_review_note = ${status === "rejected" ? reviewNote : null}
          WHERE id = ${id}
        `;
      }

      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address, user_agent)
        VALUES (${admin.id}, ${status === "approved" ? "verification_document_approved" : "verification_document_rejected"},
                'shop_verification_document', ${numericDocumentId}, ${clientKey(request)},
                ${String(request.headers.get("user-agent") || "").slice(0, 300)})
      `;

      return { document: updatedDocument, identityVerificationStatus };
    });

    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (["shop_missing", "document_missing", "already_reviewed"].includes(error?.code)) {
      const statusCode = error.code === "already_reviewed" ? 409 : 404;
      return Response.json({ error: error.message }, { status: statusCode });
    }
    console.error("[admin/shop/document review] failed:", error?.message || error);
    return Response.json({ error: "Impossible d'enregistrer la décision de vérification." }, { status: 500 });
  }
}
