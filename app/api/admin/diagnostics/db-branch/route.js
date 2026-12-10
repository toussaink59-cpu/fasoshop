import sql from "@/lib/db";
import { adminGuard } from "@/lib/adminAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Temporary, read-only diagnostic for PR #40 Preview.
// Returns only Neon branch identity; never returns connection details.
export async function GET(request) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  try {
    const [result] = await sql`
      SELECT current_setting('neon.branch_id', true) AS branch_id
    `;

    return Response.json(
      { branchId: result?.branch_id ?? null },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
          Vary: "Cookie",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Diagnostic de base de données indisponible." },
      {
        status: 503,
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
          Vary: "Cookie",
        },
      },
    );
  }
}
