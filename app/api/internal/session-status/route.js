import sql from "@/lib/db";
import { timingSafeEqual } from "crypto";
import { isEmailVerificationSatisfied } from "@/lib/preview-test-account-access.mjs";

// GET /api/internal/session-status?uid=123
// Réservé au middleware (secret partagé). Ne jamais exposer publiquement.
export async function GET(request) {
  const secret = request.headers.get("x-internal-secret");
  const expected = process.env.INTERNAL_STATUS_SECRET || "";
  if (!secret || secret.length !== expected.length) {
    return Response.json({ error: "Accès refusé." }, { status: 403 });
  }
  const secretBuffer = Buffer.from(secret, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (!timingSafeEqual(secretBuffer, expectedBuffer)) {
    return Response.json({ error: "Accès refusé." }, { status: 403 });
  }

  const uid = Number(new URL(request.url).searchParams.get("uid"));
  if (!Number.isInteger(uid) || uid <= 0) {
    return Response.json({ error: "uid invalide." }, { status: 400 });
  }

  const [row] = await sql`
    SELECT u.email, u.status AS user_status, u.token_version AS token_version,
           u.email_verified_at AS email_verified_at, s.status AS shop_status,
           current_setting('neon.branch_id', true) AS database_branch_id
    FROM users u
    LEFT JOIN shops s ON s.vendor_id = u.id
    WHERE u.id = ${uid}
  `;

  if (!row) {
    return Response.json({
      user_status: null, token_version: null, email_verified_at: null,
      email_verification_satisfied: false, shop_status: null,
    });
  }

  return Response.json({
    user_status: row.user_status,
    token_version: row.token_version,
    email_verified_at: row.email_verified_at,
    email_verification_satisfied: isEmailVerificationSatisfied(row),
    shop_status: row.shop_status,
  });
}
