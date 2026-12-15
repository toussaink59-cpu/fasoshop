import { timingSafeEqual } from "crypto";
import { getSessionStatus } from "@/lib/session-status";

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

  const st = await getSessionStatus(uid);
  if (!st) {
    return Response.json({
      user_status: null, token_version: null, email_verified_at: null,
      email_verification_satisfied: false, shop_status: null,
    });
  }
  return Response.json(st);
}
