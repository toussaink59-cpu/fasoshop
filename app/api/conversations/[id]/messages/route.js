import sql from "@/lib/db";
import { getConversationAccess, getConversationThread } from "@/lib/queries/conversationThread";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export async function GET(request, { params }) {
  const userId = request.headers.get("x-user-id");
  const { id } = await params;
  const thread = await getConversationThread(id, userId);
  if (!thread) return Response.json({ error: "Accès non autorisé." }, { status: 403 });
  return Response.json(thread, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ error: "Connexion requise." }, { status: 401 });
  if (!(await rateLimit(`conversation-message:${userId}:${clientKey(request)}`, { limit: 20, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop de messages envoyés. Attendez une minute." }, { status: 429 });
  }
  const { id } = await params;
  const conversationId = Number(id);
  if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
    return Response.json({ error: "Conversation invalide." }, { status: 400 });
  }

  try {
    const { body, imagePath } = await request.json();
    const cleanBody = typeof body === "string" ? body.trim() : "";
    if (!cleanBody && !imagePath) {
      return Response.json({ error: "Le message ne peut pas être vide." }, { status: 400 });
    }
    const access = await getConversationAccess(conversationId, userId);
    if (!access) return Response.json({ error: "Accès non autorisé." }, { status: 403 });

    let storedImagePath = null;
    if (imagePath !== undefined && imagePath !== null) {
      if (typeof imagePath !== "string" || imagePath.length > 300 ||
          !imagePath.startsWith(`conversations/${conversationId}/${userId}/`) ||
          imagePath.includes("..") ||
          !/^[a-zA-Z0-9/_-]+\.(?:jpg|png|webp)$/.test(imagePath)) {
        return Response.json({ error: "Pièce jointe invalide. Envoyez à nouveau la photo." }, { status: 400 });
      }
      storedImagePath = `private:${imagePath}`;
    }

    const [message] = await sql`
      INSERT INTO messages (conversation_id, sender_id, sender_role, body, image_url)
      VALUES (${conversationId}, ${userId}, ${access.role}, ${cleanBody || "Photo"}, ${storedImagePath})
      RETURNING id, sender_id, sender_role, body, image_url, created_at
    `;
    await sql`UPDATE conversations SET last_message_at = NOW() WHERE id = ${conversationId}`;

    return Response.json({
      message: {
        ...message,
        image_url: storedImagePath ? `/api/conversations/${conversationId}/attachments/${message.id}` : null,
      },
    }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[conversation messages] send failed:", error?.message || error);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
