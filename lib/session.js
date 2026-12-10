// Helper Server-only : récupère l'utilisateur connecté à partir du cookie JWT.
// Utilisable à la fois dans les Server Components (app/page.js, app/shop/page.js...)
// et dans les API routes (ex: /api/auth/me), pour éviter de dupliquer la logique
// de vérification de session à deux endroits.
import { cookies } from "next/headers";
import sql from "@/lib/db";
import { verifyToken, AUTH_COOKIE_NAME } from "@/lib/auth";
import { isEmailVerificationSatisfied } from "@/lib/preview-test-account-access.mjs";

/**
 * Récupère l'utilisateur connecté depuis le cookie JWT.
 *
 * SÉCURITÉ : retourne null si le compte est suspendu,
 * même si le JWT est valide. Cela garantit qu'un admin peut
 * suspendre un compte et que la suspension prend effet immédiatement
 * sur toutes les pages (pas seulement les API).
 *
 * @returns {Promise<{id, email, full_name, role, status}|null>}
 */
export async function getCurrentUser({ allowUnverified = false } = {}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = await verifyToken(token);
  if (!payload) return null;

  // Vérifier le statut en base (pas seulement dans le JWT).
  const [user] = await sql`
    SELECT id, email, full_name, role, status, email_verified_at, token_version,
           current_setting('neon.branch_id', true) AS database_branch_id
    FROM users
    WHERE id = ${payload.userId}
      AND status <> 'suspended'
  `;
  if (!user) return null;
  if (Number(payload.tokenVersion ?? 0) !== Number(user.token_version ?? 0)) return null;

  const emailVerificationSatisfied = isEmailVerificationSatisfied(user);
  if (!allowUnverified && !emailVerificationSatisfied) return null;

  const safeUser = { ...user };
  delete safeUser.database_branch_id;
  delete safeUser.token_version;
  return {
    ...safeUser,
    email_verification_satisfied: emailVerificationSatisfied,
  };
}
