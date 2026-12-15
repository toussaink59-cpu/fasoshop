import sql from "@/lib/db";
import { getConversationAccess, getConversationThread } from "@/lib/queries/conversationThread";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";

// GET /api/conversations/[id]/messages
export async function GET(request, { params }) {
  const userId = request.headers.get("x-user-id");
  const { id } = await params;

  const thread = await getConversationThread(id, userId);
  if (!thread) {
    return Response.json({ error: "Accès non autorisé." }, { status: 403 });
  }

  return Response.json(thread);
}

// POST /api/conversations/[id]/messages
// body: { body, imageUrl? } — texte et/ou photo
export async function POST(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ error: "Connexion requise." }, { status: 401 });
  if (!(await rateLimit(`conversation-message:${userId}:${clientKey(request)}`, { limit: 20, windowMs: 60_000 }))) return Response.json({ error: "Trop de messages envoyés. Attendez une minute." }, { status: 429 });
  const { id } = await params;

  try {
    const payload = await request.json();
    if (payload && Object.prototype.hasOwnProperty.call(payload, "imageUrl")) {
      return Response.json({
        error: "Les photos doivent être envoyées par le dépôt privé de la conversation.",
      }, { status: 400 });
    }

    const cleanBody = typeof payload?.body === "string" ? payload.body.trim() : "";
    if (!cleanBody || cleanBody.length > 5000) {
      return Response.json({ error: "Le message doit contenir entre 1 et 5 000 caractères." }, { status: 400 });
    }

    const access = await getConversationAccess(id, userId);
    if (!access) {
      return Response.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const [message] = await sql`
      INSERT INTO messages (conversation_id, sender_id, sender_role, body)
      VALUES (${id}, ${userId}, ${access.role}, ${cleanBody})
      RETURNING id, sender_id, sender_role, body, image_url, created_at
    `;

    await sql`UPDATE conversations SET last_message_at = NOW() WHERE id = ${id}`;

    return Response.json({ message }, { status: 201 });
  } catch (err) {
    console.error("Erreur envoi message:", err);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
