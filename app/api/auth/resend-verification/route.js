// POST /api/auth/resend-verification
// Renvoie le lien de vérification à l'utilisateur connecté.
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import sql from "@/lib/db";
import { sendVerificationEmail } from "@/lib/emailVerification";
import { rateLimit } from "@/lib/rate-limit";

export async function POST() {
  const user = await getCurrentUser({ allowUnverified: true });
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  if (!(await rateLimit(`resend-verif:${user.id}`, { limit: 3, windowMs: 3_600_000 }))) {
    return NextResponse.json(
      { error: "Trop de demandes. Réessayez dans une heure." },
      { status: 429 }
    );
  }

  const [row] = await sql`SELECT email_verified_at FROM users WHERE id = ${user.id}`;
  if (row?.email_verified_at) return NextResponse.json({ ok: true, alreadyVerified: true });

  await sendVerificationEmail(user);
  return NextResponse.json({ ok: true });
}
