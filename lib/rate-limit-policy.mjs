import { createHash } from "node:crypto";

/**
 * Autorise le backend PostgreSQL uniquement sur Vercel Preview ou en local
 * non-production, et seulement après opt-in explicite.
 */
export function isPostgresPreviewRateLimitEnabled(env = process.env) {
  if (String(env.RATE_LIMIT_STORAGE || "").trim().toLowerCase() !== "postgres") {
    return false;
  }

  const vercelEnv = String(env.VERCEL_ENV || "").trim().toLowerCase();
  const nodeEnv = String(env.NODE_ENV || "").trim().toLowerCase();

  if (vercelEnv === "production") return false;
  if (vercelEnv === "preview") return true;
  if (vercelEnv === "development") return nodeEnv !== "production";

  // Local non-production uniquement lorsque VERCEL_ENV n'est pas défini.
  return vercelEnv === "" && nodeEnv !== "production";
}

/**
 * Le stockage PostgreSQL conserve uniquement une empreinte SHA-256 de la clé.
 */
export function hashRateLimitKey(key) {
  if (typeof key !== "string") {
    throw new TypeError("La clé rate-limit doit être une chaîne.");
  }
  return createHash("sha256").update(key, "utf8").digest("hex");
}
