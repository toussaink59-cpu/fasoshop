// lib/session-status.js
// Lecture de l'état « temps réel » d'un compte (statut, version de jeton,
// vérification e-mail, statut de boutique).
//
// Utilisé par :
//  - proxy.js (runtime Node.js) : lecture DIRECTE en base, sans appel HTTP
//    vers soi-même. L'ancien saut `fetch(/api/internal/session-status)` pouvait
//    échouer sur Vercel (secret absent du scope Preview, Deployment Protection
//    qui répond 401 aux appels serveur-à-serveur…) et se traduisait toujours
//    par un « Accès refusé. » sans cause visible.
//  - app/api/internal/session-status/route.js (conservée, protégée par secret).
import sql from "@/lib/db";
import { isEmailVerificationSatisfied } from "@/lib/preview-test-account-access.mjs";

/**
 * @param {number|string} userId
 * @returns {Promise<null | {
 *   user_status: string, token_version: number, email_verified_at: Date|null,
 *   email_verification_satisfied: boolean, shop_status: string|null }>}
 *   null si l'utilisateur n'existe pas. Lève une erreur si la base est injoignable.
 */
export async function getSessionStatus(userId) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) return null;

  const [row] = await sql`
    SELECT u.email, u.status AS user_status, u.token_version AS token_version,
           u.email_verified_at AS email_verified_at, s.status AS shop_status,
           current_setting('neon.branch_id', true) AS database_branch_id
    FROM users u
    LEFT JOIN shops s ON s.vendor_id = u.id
    WHERE u.id = ${uid}
  `;
  if (!row) return null;

  return {
    user_status: row.user_status,
    token_version: row.token_version,
    email_verified_at: row.email_verified_at,
    email_verification_satisfied: isEmailVerificationSatisfied(row),
    shop_status: row.shop_status,
  };
}
