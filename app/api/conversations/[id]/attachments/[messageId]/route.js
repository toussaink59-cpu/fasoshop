export const runtime = "nodejs";

import { get } from "@vercel/blob";
import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getConversationAccess } from "@/lib/queries/conversationThread";

export async function GET(_request, { params }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Authentification requise.", { status: 401 });
  const { id, messageId } = await params;
  const conversationId = Number(id);
  const numericMessageId = Number(messageId);
  if (!Number.isSafeInteger(conversationId) || conversationId <= 0 ||
      !Number.isSafeInteger(numericMessageId) || numericMessageId <= 0) {
    return new Response("Pièce jointe introuvable.", { status: 404 });
  }

  const access = await getConversationAccess(conversationId, user.id);
  if (!access) return new Response("Accès non autorisé.", { status: 403 });

  try {
    const [message] = await sql`
      SELECT image_url FROM messages
      WHERE id = ${numericMessageId} AND conversation_id = ${conversationId}
    `;
    const stored = message?.image_url || "";
    if (!stored.startsWith("private:")) return new Response("Pièce jointe introuvable.", { status: 404 });

    const token = process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) return new Response("Stockage privé non configuré.", { status: 503 });
    const pathname = stored.slice("private:".length);
    if (!pathname.startsWith(`conversations/${conversationId}/`)) {
      return new Response("Pièce jointe introuvable.", { status: 404 });
    }
    const result = await get(pathname, { access: "private", token, useCache: false });
    if (!result || result.statusCode !== 200) return new Response("Pièce jointe introuvable.", { status: 404 });
    const contentType = result.blob.contentType;
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
      return new Response("Type de fichier non autorisé.", { status: 415 });
    }
    return new Response(result.stream, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    console.error("[conversation attachment] delivery failed:", error?.message || error);
    return new Response("Impossible d'ouvrir cette pièce jointe.", { status: 500 });
  }
}
