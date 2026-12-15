export const runtime = "nodejs";

import { randomUUID } from "node:crypto";
import { del, put } from "@vercel/blob";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { inspectImage } from "@/lib/safeImage";
import { getConversationAccess } from "@/lib/queries/conversationThread";
import { isPrivateMediaEnabled } from "@/lib/private-media";
import sql from "@/lib/db";

// Le fichier est ajouté directement au fil de discussion et stocké en privé.
// Le transfert vers le Blob iad1 reste bloqué tant que son autorisation n'est pas régularisée.
export async function POST(request, { params }) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }

  if (!isPrivateMediaEnabled()) {
    return Response.json({
      error: "Le partage sécurisé de photos est temporairement indisponible. Vous pouvez toujours envoyer un message texte.",
    }, { status: 503 });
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

  const token = process.env.BLOB_READ_WRITE_TOKEN;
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

    const pathname = `conversations/${conversationId}/${userId}-${randomUUID()}.${check.ext}`;
    const blob = await put(pathname, file, {
      access: "private",
      contentType: check.type,
      token,
      addRandomSuffix: true,
    });

    try {
      const message = await sql.begin(async (tx) => {
        const [created] = await tx`
          INSERT INTO messages (conversation_id, sender_id, sender_role, body, image_path)
          VALUES (${conversationId}, ${userId}, ${access.role}, 'Photo', ${blob.pathname})
          RETURNING id, sender_id, sender_role, body, created_at
        `;
        await tx`UPDATE conversations SET last_message_at = NOW() WHERE id = ${conversationId}`;
        return created;
      });

      return Response.json({
        message: { ...message, has_private_image: true, image_url: null },
      }, { status: 201 });
    } catch (error) {
      await del(blob.pathname, { token }).catch(() => {});
      throw error;
    }
  } catch (error) {
    console.error("[conversation/upload] Upload impossible:", error?.message || "unknown");
    return Response.json({ error: "Impossible d'envoyer cette photo." }, { status: 500 });
  }
}
