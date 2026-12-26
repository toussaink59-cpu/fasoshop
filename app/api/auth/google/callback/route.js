import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { signToken, AUTH_COOKIE_NAME } from "@/lib/auth";

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = process.env.NEXT_PUBLIC_SITE_URL
  ? process.env.NEXT_PUBLIC_SITE_URL + "/api/auth/google/callback"
  : "http://localhost:3000/api/auth/google/callback";

// P0-04 (audit) : verification state OAuth anti-CSRF
const STATE_COOKIE = "oauth_state";

async function exchangeCodeForUser(code) {
  // 1. Échanger code contre tokens
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) throw new Error("Echange code échoué");
  const { access_token } = await tokenRes.json();

  // 2. Récupérer profil utilisateur
  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: "Bearer " + access_token },
  });
  if (!userRes.ok) throw new Error("Récupération profil échouée");
  return await userRes.json();
}

export async function GET(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const receivedState = url.searchParams.get("state");

  if (error || !code) {
    return NextResponse.redirect(new URL("/login?error=google_denied", request.url));
  }

  // P0-04 : verification state anti-CSRF
  const storedState = request.cookies.get(STATE_COOKIE)?.value;
  if (!receivedState || !storedState || receivedState !== storedState) {
    console.error("[OAuth] State mismatch ou absent - attaque CSRF probable");
    const response = NextResponse.redirect(new URL("/login?error=invalid_state", request.url));
    response.cookies.delete(STATE_COOKIE);
    return response;
  }

  try {
    const g = await exchangeCodeForUser(code);
    if (!g.email || !g.sub) throw new Error("Email Google manquant");

    // 🔒 Corrige une faille de prise de contrôle de compte : Google renvoie
    // un champ email_verified dans sa réponse userinfo. Sans cette
    // vérification, lier ou créer un compte à partir d'un e-mail non
    // confirmé par Google permettrait potentiellement à quelqu'un de se
    // connecter avec l'adresse de quelqu'un d'autre et de prendre le
    // contrôle d'un compte Kimoxa existant sans jamais connaître son mot
    // de passe. Référence : OWASP "OAuth account hijacking via unverified
    // email". On refuse tout le flux (liaison ET création) si l'e-mail
    // n'est pas explicitement confirmé par Google.
    if (g.email_verified !== true && g.email_verified !== "true") {
      console.error("[OAuth] Email Google non vérifié - refus:", g.email);
      const response = NextResponse.redirect(new URL("/login?error=google_email_unverified", request.url));
      response.cookies.delete(STATE_COOKIE);
      return response;
    }

    // Chercher user par email
    let [user] = await sql`SELECT * FROM users WHERE email = ${g.email}`;

    if (user) {
      // Anti « pré-détournement » : si ce compte n'a jamais prouvé qu'il possède
      // l'adresse, son mot de passe a pu être choisi par un tiers. Google vient
      // de prouver le propriétaire : on neutralise l'ancien mot de passe et les
      // sessions existantes (« Mot de passe oublié » permet d'en créer un).
      // `=== null` : si la colonne n'existe pas, on ne touche à rien.
      if (user.email_verified_at === null) {
        const unusable = await hash(randomBytes(32).toString("hex"), 10);
        const [reset] = await sql`
          UPDATE users
          SET password_hash = ${unusable}, token_version = COALESCE(token_version, 0) + 1
          WHERE id = ${user.id}
          RETURNING token_version
        `;
        user.token_version = reset.token_version;
      }

      // Lier compte Google si pas encore fait
      if (!user.google_id) {
        await sql`UPDATE users SET google_id = ${g.sub}, google_picture = ${g.picture || null}, provider = COALESCE(provider, 'local') WHERE id = ${user.id}`;
        user.google_id = g.sub;
        user.google_picture = g.picture;
      }
    } else {
      // Un nouveau compte doit accepter les documents légaux dans le formulaire
      // d'inscription. OAuth reste disponible pour les comptes déjà existants.
      const response = NextResponse.redirect(
        new URL("/register?error=google_signup_requires_terms", request.url)
      );
      response.cookies.delete(STATE_COOKIE);
      return response;
    }

    // Google a confirmé cette adresse (contrôlé plus haut) : on la marque vérifiée.
    // Best-effort : n'empêche jamais la connexion (ex. migration 041 pas encore appliquée).
    await sql`UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = ${user.id}`;

    // Enrichir payload JWT (comme /api/auth/login)
    const tokenPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.token_version,
    };
    if (user.role === "vendor") {
      const [shop] = await sql`SELECT id, status FROM shops WHERE vendor_id = ${user.id}`;
      if (shop) {
        tokenPayload.shopId = shop.id;
        tokenPayload.shopStatus = shop.status;
      }
    }

    const token = await signToken(tokenPayload);
    const redirectPath =
      user.role === "admin" ? "/admin/dashboard" :
      user.role === "vendor" ? "/vendor/dashboard" : "/";

    const response = NextResponse.redirect(new URL(redirectPath, request.url));
    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    
    // P0-04 : supprimer cookie state après usage (one-time use)
    response.cookies.delete(STATE_COOKIE);
    
    return response;
  } catch (err) {
    console.error("Google callback error:", err);
    const response = NextResponse.redirect(new URL("/login?error=google_failed", request.url));
    response.cookies.delete(STATE_COOKIE);
    return response;
  }
}
