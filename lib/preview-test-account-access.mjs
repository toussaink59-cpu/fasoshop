// Accès exceptionnel réservé aux comptes de démonstration sur une Preview isolée.
// Le contrôle échoue volontairement si l'environnement ou la branche Neon ne correspondent pas.
export function isPreviewTestAccountAllowed(email, databaseBranchId, env = process.env) {
  if (typeof email !== "string" || !email.trim()) return false;
  if (env.VERCEL_ENV !== "preview") return false;
  if (env.KIMOXA_PREVIEW_TEST_ACCOUNTS_ENABLED !== "1") return false;
  const expectedBranchId = env.KIMOXA_PREVIEW_TEST_BRANCH_ID?.trim();
  if (!expectedBranchId || !databaseBranchId || databaseBranchId !== expectedBranchId) return false;
  const allowedEmails = new Set(
    (env.KIMOXA_PREVIEW_TEST_ACCOUNT_EMAILS || "")
      .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean)
  );
  return allowedEmails.has(email.trim().toLowerCase());
}
export function isEmailVerificationSatisfied(user, env = process.env) {
  if (user?.email_verified_at) return true;
  return isPreviewTestAccountAllowed(user?.email, user?.database_branch_id, env);
}
