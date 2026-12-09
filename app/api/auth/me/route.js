import { getCurrentUser } from "@/lib/session";

// Accessible aux comptes non vérifiés pour afficher leur état et le parcours de confirmation.
export async function GET() {
  const user = await getCurrentUser({ allowUnverified: true });
  if (!user) return Response.json({ user: null });
  return Response.json({ user });
}
