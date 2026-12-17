export const runtime = "nodejs";

import { get } from "@vercel/blob";
import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";
import { clientKey } from "@/lib/rate-limit";
import { privateDocumentsReadOptions } from "@/lib/private-documents-storage.mjs";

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
