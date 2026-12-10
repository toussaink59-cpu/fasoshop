// Helper Server-only : récupère l'utilisateur connecté à partir du cookie JWT.
// Utilisable à la fois dans les Server Components et dans les API routes.
import { cookies } from "next/headers";
import sql from "@/lib/db";
import { verifyToken, AUTH_COOKIE_NAME } from "@/lib/auth";
import { isEmailVerificationSatisfied } from "@/lib/preview-test-account-access.mjs";

/**
 * Retourne null pour les sessions invalides, suspendues ou non vérifiées,
 * sauf pour les comptes explicitement autorisés sur la Preview isolée.
 */
export async function getCurrentUser({ allowUnverified = false } = {}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload) return null;

  const [user] = await sql`
    SELECT id, email, full_name, role, status, email_verified_at,
           current_setting('neon.branch_id', true) AS database_branch_id
    FROM users
    WHERE id = ${payload.userId}
      AND status <> 'suspended'
  `;
  if (!user) return null;

  const emailVerificationSatisfied = isEmailVerificationSatisfied(user);
  if (!allowUnverified && !emailVerificationSatisfied) return null;

  const { database_branch_id: _databaseBranchId, ...safeUser } = user;
  return { ...safeUser, email_verification_satisfied: emailVerificationSatisfied };
}
