// GET ne consomme jamais le jeton : les scanners d'e-mails prévisualisent parfois les liens.
import { NextResponse } from "next/server";
import { consumeVerificationToken } from "@/lib/emailVerification";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export async function GET(request) {
  const token = new URL(request.url).searchParams.get("token");
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    return NextResponse.redirect(new URL("/verifier-email?statut=invalide", request.url));
  }
  return NextResponse.redirect(
    new URL("/verifier-email?token=" + encodeURIComponent(token), request.url)
  );
}

export async function POST(request) {
  const go = (statut) => NextResponse.redirect(
    new URL("/verifier-email?statut=" + statut, request.url),
    303
  );
  try {
    if (!(await rateLimit("verify-email:" + clientKey(request), { limit: 20, windowMs: 3_600_000 }))) {
      return go("trop-de-tentatives");
    }
    let token = null;
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const body = await request.json().catch(() => ({}));
      token = body.token;
    } else {
      const form = await request.formData();
      token = form.get("token");
    }
    return go((await consumeVerificationToken(token)) ? "ok" : "invalide");
  } catch (err) {
    console.error("Erreur verify-email:", err);
    return go("erreur");
  }
}
