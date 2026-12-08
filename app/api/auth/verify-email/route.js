// GET /api/auth/verify-email?token=...
// Lien reçu par e-mail. Public par design : protégé par un jeton aléatoire
// à usage unique. Redirige vers une page de résultat.
import { NextResponse } from "next/server";
import { consumeVerificationToken } from "@/lib/emailVerification";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export async function GET(request) {
  const origin = new URL(request.url).origin;
  const go = (statut) => NextResponse.redirect(`${origin}/verifier-email?statut=${statut}`);
  try {
    if (!(await rateLimit(`verify-email:${clientKey(request)}`, { limit: 20, windowMs: 3_600_000 }))) {
      return go("trop-de-tentatives");
    }
    const token = new URL(request.url).searchParams.get("token");
    return go((await consumeVerificationToken(token)) ? "ok" : "invalide");
  } catch (err) {
    console.error("Erreur verify-email:", err);
    return go("erreur");
  }
}
