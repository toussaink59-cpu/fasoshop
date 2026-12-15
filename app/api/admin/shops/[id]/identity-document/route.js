export const runtime = "nodejs";

import { get } from "@vercel/blob";
import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";

const LEGACY_DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

export async function GET(request, { params }) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  const { id } = await params;
  if (!/^\d+$/.test(String(id))) {
    return Response.json({ error: "Boutique introuvable." }, { status: 404 });
  }

  try {
    const [shop] = await sql`
      SELECT id_document_path, id_document_url
      FROM shops
      WHERE id = ${Number(id)}
      LIMIT 1
    `;
    if (!shop) return Response.json({ error: "Boutique introuvable." }, { status: 404 });

    const headers = {
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
    };

    if (shop.id_document_path) {
      const token = process.env.BLOB_READ_WRITE_TOKEN;
      if (!token) return Response.json({ error: "Stockage privé indisponible." }, { status: 503 });

      const result = await get(shop.id_document_path, { access: "private", token });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return Response.json({ error: "Justificatif introuvable." }, { status: 404 });
      }
      headers["Content-Type"] = result.blob.contentType || "application/octet-stream";
      return new Response(result.stream, { status: 200, headers });
    }

    // Compatibilité transitoire : lecture d'anciens justificatifs base64
    // conservés dans Neon. Ne jamais accepter une URL distante à cet endroit.
    if (typeof shop.id_document_url === "string") {
      const match = shop.id_document_url.match(LEGACY_DATA_URL);
      if (match) {
        const bytes = Buffer.from(match[2], "base64");
        if (bytes.length > 2_000_000) {
          return Response.json({ error: "Ancien justificatif trop volumineux." }, { status: 413 });
        }
        headers["Content-Type"] = `image/${match[1]}`;
        return new Response(bytes, { status: 200, headers });
      }
    }

    return Response.json({ error: "Aucun justificatif disponible." }, { status: 404 });
  } catch (error) {
    console.error("[admin/shops/identity-document] Lecture impossible:", error?.message || "unknown");
    return Response.json({ error: "Impossible de charger le justificatif." }, { status: 500 });
  }
}
