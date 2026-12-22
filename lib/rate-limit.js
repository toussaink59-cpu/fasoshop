// lib/rate-limit.js
// Rate-limit distribué via Upstash Redis en Production.
// En Preview, un stockage PostgreSQL partagé peut être activé explicitement.
// Le stockage mémoire reste réservé au développement local et aux tests.

import { Redis } from "@upstash/redis";
import {
  hashRateLimitKey,
  isPostgresPreviewRateLimitEnabled,
} from "./rate-limit-policy.mjs";

let redisClient;
let postgresClientPromise;
let postgresCleanupCounter = 0;

function getRedisClient() {
  if (!redisClient) {
    // Vercel Marketplace peut préfixer les variables de la ressource (ici KIMOXA_).
    const url = process.env.KIMOXA_KV_REST_API_URL
      || process.env.UPSTASH_REDIS_REST_URL
      || process.env.KV_REST_API_URL;
    const token = process.env.KIMOXA_KV_REST_API_TOKEN
      || process.env.UPSTASH_REDIS_REST_TOKEN
      || process.env.KV_REST_API_TOKEN;
    if (!url || !token) throw new Error("Configuration Redis absente.");
    redisClient = new Redis({ url, token });
  }
  return redisClient;
}

async function getPostgresClient() {
  if (!postgresClientPromise) {
    // Import paresseux : DATABASE_URL n'est pas nécessaire lorsque Redis est utilisé.
    postgresClientPromise = import("./db.js").then((module) => module.default);
  }
  return postgresClientPromise;
}

const __testMemoryStore = new Map();

/** Isole les compteurs par projet, environnement et branche Vercel. */
function getRateLimitScope() {
  const project = process.env.VERCEL_PROJECT_ID || "local";
  const environment = process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown";
  const branch = environment === "preview" ? (process.env.VERCEL_GIT_COMMIT_REF || "preview") : "";
  return [project, environment, branch].filter(Boolean).join(":");
}
function __testMemoryRateLimit(key, limit, windowMs) {
  const now = Date.now();
  const windowStart = now - windowMs;
  let entry = __testMemoryStore.get(key);
  if (!entry || entry.windowStart < windowStart) {
    entry = { count: 1, windowStart: now };
    __testMemoryStore.set(key, entry);
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

function __localMemoryRateLimit(key, limit, windowMs) {
  if (!global.rateLimitStore) global.rateLimitStore = new Map();
  const now = Date.now();
  const store = global.rateLimitStore;
  let record = store.get(key);
  if (!record || now >= record.resetTime) {
    record = { count: 0, resetTime: now + windowMs };
  }
  record.count += 1;
  store.set(key, record);
  return record.count <= limit;
}

async function postgresRateLimit(key, limit, windowMs) {
  const sql = await getPostgresClient();
  const bucketKey = hashRateLimitKey(key);

  // UPSERT atomique : les compteurs concurrents sont incrémentés dans PostgreSQL.
  // Les clés brutes (IP, identifiant utilisateur, e-mail) ne sont jamais stockées.
  const rows = await sql`
    INSERT INTO public.api_rate_limit_windows AS rl_window
      (bucket_key, window_started_at, request_count, window_expires_at, updated_at)
    VALUES (
      ${bucketKey},
      NOW(),
      1,
      NOW() + (${windowMs}::double precision * INTERVAL '1 millisecond'),
      NOW()
    )
    ON CONFLICT (bucket_key) DO UPDATE
    SET
      window_started_at = CASE
        WHEN rl_window.window_expires_at <= NOW() THEN NOW()
        ELSE rl_window.window_started_at
      END,
      request_count = CASE
        WHEN rl_window.window_expires_at <= NOW() THEN 1
        ELSE rl_window.request_count + 1
      END,
      window_expires_at = CASE
        WHEN rl_window.window_expires_at <= NOW()
          THEN NOW() + (${windowMs}::double precision * INTERVAL '1 millisecond')
        ELSE rl_window.window_expires_at
      END,
      updated_at = NOW()
    RETURNING request_count
  `;

  const count = Number(rows[0]?.request_count);
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error("Compteur PostgreSQL invalide.");
  }

  // Nettoyage opportuniste et borné, une fois par 250 requêtes par instance.
  postgresCleanupCounter += 1;
  if (postgresCleanupCounter >= 250) {
    postgresCleanupCounter = 0;
    try {
      await sql`
        WITH stale AS (
          SELECT bucket_key
          FROM public.api_rate_limit_windows
          WHERE window_expires_at < NOW() - INTERVAL '1 hour'
          ORDER BY window_expires_at
          LIMIT 500
        )
        DELETE FROM public.api_rate_limit_windows AS expired
        USING stale
        WHERE expired.bucket_key = stale.bucket_key
      `;
    } catch (error) {
      // Le nettoyage n'affecte pas le compteur déjà écrit atomiquement.
      console.error("[rate-limit] Nettoyage PostgreSQL ignoré:", error?.message || error);
    }
  }

  return count <= limit;
}

export const clientIP = (req) => {
  if (req.headers && typeof req.headers.get === "function") {
    // x-real-ip est fourni par la plateforme d'hébergement ; x-forwarded-for
    // reste un recours pour les environnements qui ne renseignent pas ce champ.
    const candidate = req.headers.get("x-real-ip")
      || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim()
      || "unknown";
    return String(candidate).slice(0, 64);
  }
  return String(req.ip || req.connection?.remoteAddress || "unknown").slice(0, 64);
};

export const clientUA = (req) => {
  if (req.headers && typeof req.headers.get === "function") {
    return req.headers.get("user-agent") || "unknown";
  }
  return req.headers?.["user-agent"] || "unknown";
};

export const clientKey = (req) => clientIP(req);

/**
 * Rate-limit distribué avec backend choisi selon l'environnement.
 * - Production : Upstash Redis obligatoire, fail-closed en cas d'erreur.
 * - Preview/local non-production : PostgreSQL seulement sur opt-in explicite.
 * - Développement local : Map mémoire si aucun backend n'est configuré.
 * - Tests : Map isolée pour éviter tout accès réseau.
 *
 * @param {string} key - Clé unique de limitation (non stockée en clair dans PostgreSQL).
 * @param {object} options - { limit: 5, windowMs: 60000 }
 * @returns {Promise<boolean>} true si autorisé, false si bloqué ou backend indisponible.
 */
export async function rateLimit(key, options = {}) {
  if (typeof key !== "string" || !key || key.length > 512) return false;

  // Bypass E2E réservé aux environnements qui ne sont pas Production.
  if (
    process.env.NODE_ENV !== "production"
    && process.env.ALLOW_TEST_HELPERS === "1"
    && !key.toLowerCase().includes("login")
  ) return true;

  const scopedKey = `${getRateLimitScope()}:${key}`;
  const limit = Math.max(1, Math.floor(Number(options.limit) || 5));
  const windowMs = Math.max(1_000, Number(options.windowMs) || 60_000);

  if (process.env.NODE_ENV === "test") {
    return __testMemoryRateLimit(scopedKey, limit, windowMs);
  }

  const storageMode = String(process.env.RATE_LIMIT_STORAGE || "").trim().toLowerCase();
  if (storageMode === "postgres") {
    // Même avec opt-in, PostgreSQL ne doit jamais devenir le backend Production.
    if (!isPostgresPreviewRateLimitEnabled(process.env)) {
      console.error("[rate-limit] Mode PostgreSQL refusé hors Preview/local non-production.");
      return false;
    }

    try {
      return await postgresRateLimit(scopedKey, limit, windowMs);
    } catch (error) {
      // En mode PostgreSQL explicite, aucune bascule vers une Map locale :
      // une panne DB doit bloquer plutôt que désactiver la protection distribuée.
      console.error("[rate-limit] PostgreSQL indisponible, requête refusée:", error?.message || error);
      return false;
    }
  }

  const redisConfigured = Boolean(
    (process.env.KIMOXA_KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)
    && (process.env.KIMOXA_KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)
  );

  if (!redisConfigured) {
    // Aperçus Vercel (VERCEL_ENV=preview) sans Redis ni opt-in PostgreSQL : Map mémoire
    // par instance, pour ne pas bloquer connexion et catalogue. Jamais en Production.
    if (String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "preview") {
      return __localMemoryRateLimit(scopedKey, limit, windowMs);
    }
    if (process.env.NODE_ENV === "production") {
      console.error("[rate-limit] Redis absent en production: requête refusée.");
      return false;
    }
    return __localMemoryRateLimit(scopedKey, limit, windowMs);
  }

  try {
    const redisKey = `rl:{${scopedKey}}`;
    // INCR + EXPIRE en Lua : une seule opération atomique côté Redis.
    const count = Number(await getRedisClient().eval(
      "#!lua flags=allow-key-locking\nlocal n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return n",
      [redisKey],
      [String(Math.ceil(windowMs / 1_000))]
    ));
    if (!Number.isFinite(count) || count < 1) {
      throw new Error("Compteur Redis invalide.");
    }
    return count <= limit;
  } catch (error) {
    console.error("[rate-limit] Redis indisponible:", error?.message || error);
    if (process.env.NODE_ENV === "production") return false;
    return __localMemoryRateLimit(key, limit, windowMs);
  }
}
