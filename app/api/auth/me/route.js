import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ user: null });

  // email_verified_at : null = non vérifié ; absent = information indisponible
  // (ex. migration 041 pas encore appliquée) -> aucun bandeau affiché à tort.
  try {
    const [row] = await sql`SELECT email_verified_at FROM users WHERE id = ${user.id}`;
    return Response.json({ user: { ...user, email_verified_at: row?.email_verified_at ?? null } });
  } catch {
    return Response.json({ user });
  }
}
