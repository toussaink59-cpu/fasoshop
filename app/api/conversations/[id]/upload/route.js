export const runtime = "nodejs";

import { put } from "@vercel/blob";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { inspectImage } from "@/lib/safeImage";
import { getConversationAccess } from "@/lib/queries/conversationThread";

// POST /api/conversations/:id/upload — upload an image by a conversation participant.
export async function POST(request, { params }) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }

  const { id } = await params;
  const conversationId = Number(id);
  if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
    return Response.json({ error: "Conversation invalide." }, { status: 400 });
  }

  if (!(await rateLimit(`conversation-upload:${userId}:${clientKey(request)}`, { limit: 8, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop de photos envoyées. Réessayez dans une minute." }, { status: 429 });
  }

  const access = await getConversationAccess(conversationId, userId);
  if (!access || !access.role) {
    return Response.json({ error: "Accès non autorisé." }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file.size !== "number") {
      return Response.json({ error: "Aucune image reçue." }, { status: 400 });
    }

    const check = await inspectImage(file);
    if (!check.ok) {
      return Response.json({ error: check.error }, { status: 400 });
    }

    const token = process.env.FASOIMG_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) {
      return Response.json({ error: "Service de stockage temporairement indisponible." }, { status: 503 });
    }

    const blob = await put(
      `conversations/${conversationId}/${userId}-${Date.now()}.${check.ext}`,
      file,
      { access: "public", contentType: check.type, token }
    );

    return Response.json({ url: blob.url }, { status: 201 });
  } catch (err) {
    console.error("[conversation upload]", err?.message || err);
    return Response.json({ error: "Impossible d'envoyer cette photo." }, { status: 500 });
  }
}
