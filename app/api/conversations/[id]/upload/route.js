export const runtime = "nodejs";

import { randomUUID } from "node:crypto";
import { put } from "@vercel/blob";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { inspectImage } from "@/lib/safeImage";
import { getConversationAccess } from "@/lib/queries/conversationThread";
import { privateMediaUploadsEnabled } from "@/lib/private-media.mjs";

export async function POST(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ error: "Connexion requise." }, { status: 401 });

  const { id } = await params;
  const conversationId = Number(id);
  if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
    return Response.json({ error: "Conversation invalide." }, { status: 400 });
  }
  if (!(await rateLimit(`conversation-upload:${userId}:${clientKey(request)}`, { limit: 8, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop de photos envoyées. Réessayez dans une minute." }, { status: 429 });
  }
  const access = await getConversationAccess(conversationId, userId);
  if (!access) return Response.json({ error: "Accès non autorisé." }, { status: 403 });
  if (!privateMediaUploadsEnabled()) {
    return Response.json({ error: "Le dépôt de pièces jointes privées est temporairement désactivé." }, { status: 503 });
  }

  const token = process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return Response.json({
      error: "Le stockage privé des conversations n'est pas encore configuré. Aucun fichier n'a été envoyé."
    }, { status: 503 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file.size !== "number") {
      return Response.json({ error: "Aucune image reçue." }, { status: 400 });
    }
    const check = await inspectImage(file);
    if (!check.ok) return Response.json({ error: check.error }, { status: 400 });

    const pathname = `conversations/${conversationId}/${userId}/${randomUUID()}.${check.ext}`;
    const blob = await put(pathname, file, {
      access: "private",
      contentType: check.type,
      token,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
    });
    return Response.json({ pathname: blob.pathname }, { status: 201 });
  } catch (error) {
    console.error("[conversation upload] failed:", error?.message || error);
    return Response.json({ error: "Impossible d'envoyer cette photo." }, { status: 500 });
  }
}
