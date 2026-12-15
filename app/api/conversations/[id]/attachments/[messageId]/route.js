export const runtime = "nodejs";

import { get } from "@vercel/blob";
import sql from "@/lib/db";
import { getConversationAccess } from "@/lib/queries/conversationThread";

export async function GET(request, { params }) {
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ error: "Connexion requise." }, { status: 401 });

  const { id, messageId } = await params;
  const conversationId = Number(id);
  const parsedMessageId = Number(messageId);
  if (
    !Number.isSafeInteger(conversationId) || conversationId <= 0
    || !Number.isSafeInteger(parsedMessageId) || parsedMessageId <= 0
  ) {
    return Response.json({ error: "Pièce jointe introuvable." }, { status: 404 });
  }

  const access = await getConversationAccess(conversationId, userId);
  if (!access || !access.role) {
    return Response.json({ error: "Accès non autorisé." }, { status: 403 });
  }

  try {
    const [message] = await sql`
      SELECT image_path
      FROM messages
      WHERE id = ${parsedMessageId}
        AND conversation_id = ${conversationId}
      LIMIT 1
    `;
    if (!message?.image_path) {
      return Response.json({ error: "Pièce jointe introuvable." }, { status: 404 });
    }

    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) {
      return Response.json({ error: "Stockage privé indisponible." }, { status: 503 });
    }
    const result = await get(message.image_path, { access: "private", token });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return Response.json({ error: "Pièce jointe introuvable." }, { status: 404 });
    }

    return new Response(result.stream, {
      status: 200,
      headers: {
        "Content-Type": result.blob.contentType || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[conversation/attachment] Lecture impossible:", error?.message || "unknown");
    return Response.json({ error: "Impossible de charger cette pièce jointe." }, { status: 500 });
  }
}
