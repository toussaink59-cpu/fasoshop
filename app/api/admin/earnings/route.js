import sql from "@/lib/db";
import { getAdminEarnings } from "@/lib/queries/earnings";
import { adminGuard } from "@/lib/adminAuth";

export async function GET(request) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  const userId = request.headers.get("x-user-id");
  const [user] = await sql`SELECT role FROM users WHERE id = ${userId}`;
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Accès refusé." }, { status: 403 });
  }

  const earnings = await getAdminEarnings();
  if (!earnings) return Response.json({ error: "Impossible de charger les revenus." }, { status: 500 });
  return Response.json({ earnings });
}
