import sql from "@/lib/db";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";

// DELETE /api/favorites/[productId]
// Retire un produit des favoris de l'utilisateur connecté.
export async function DELETE(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return Response.json({ error: "Connexion requise." }, { status: 401 });
  }

  const { productId } = await params;
  const numericProductId = Number(productId);
  if (!Number.isSafeInteger(numericProductId) || numericProductId <= 0) return Response.json({ error: "Produit invalide." }, { status: 400 });
  if (!(await rateLimit(`favorite-delete:${userId}:${clientKey(request)}`, { limit: 30, windowMs: 60_000 }))) return Response.json({ error: "Trop de suppressions. Réessayez dans une minute." }, { status: 429 });

  await sql`
    DELETE FROM favorites WHERE user_id = ${userId} AND product_id = ${numericProductId}
  `;

  return Response.json({ success: true });
}
