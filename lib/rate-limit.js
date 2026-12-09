// lib/rate-limit.js
// Rate-limit distribué via Upstash Redis (partagé entre toutes les instances).
// En production, Redis est obligatoire : panne ou configuration absente = refus
// prudent des requêtes protégées, jamais de fallback mémoire non partagé.

import { Redis } from "@upstash/redis";

let redisClient;
function getRedisClient() {
  if (!redisClient) {
    // Vercel Marketplace peut préfixer les variables de la ressource (ici KIMOXA_).
    // Priorité aux variables du nouveau store pour ne pas réutiliser l'ancien store archivé.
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

const __testMemoryStore = new Map();

/**
 * Isole les compteurs entre projets, environnements et branches Vercel.
 * Plusieurs déploiements Preview peuvent partager le même Redis :
 * leurs limites ne doivent pas se consommer mutuellement.
 */
function getRateLimitScope() {
  const project = process.env.VERCEL_PROJECT_ID || "local";
  const environment = process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown";
  const branch =
    environment === "preview"
      ? process.env.VERCEL_GIT_COMMIT_REF || "preview"
      : "";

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
 * Fenêtre fixe distribuée.
 * INCR est atomique côté Redis ; la première requête fixe le TTL.
 * En développement seulement, une Map locale peut être utilisée.
 */
export async function rateLimit(key, options = {}) {
  if (typeof key !== "string" || !key || key.length > 512) return false;

  // Bypass réservé aux scénarios de test explicitement activés.
  if (
    process.env.NODE_ENV !== "production"
    && process.env.ALLOW_TEST_HELPERS === "1"
    && !key.includes("login")
  ) return true;

  const scopedKey = `${getRateLimitScope()}:${key}`;
  const limit = Math.max(1, Math.floor(Number(options.limit) || 5));
  const windowMs = Math.max(1_000, Number(options.windowMs) || 60_000);
  const windowSec = Math.ceil(windowMs / 1_000);

  if (process.env.NODE_ENV === "test") {
    return __testMemoryRateLimit(scopedKey, limit, windowMs);
  }

  const redisConfigured = Boolean(
    (process.env.KIMOXA_KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)
    && (process.env.KIMOXA_KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)
  );

  if (!redisConfigured) {
    if (process.env.NODE_ENV === "production") {
      console.error("[rate-limit] Redis absent en production: requête refusée.");
      return false;
    }
    if (!global.rateLimitStore) global.rateLimitStore = new Map();
    const now = Date.now();
    const store = global.rateLimitStore;
    let record = store.get(scopedKey);
    if (!record || now >= record.resetTime) {
      record = { count: 0, resetTime: now + windowMs };
    }
    record.count += 1;
    store.set(scopedKey, record);
    return record.count <= limit;
  }

  try {
    const redisKey = `rl:{${scopedKey}}`;
    // INCR + EXPIRE en Lua : un seul aller-retour et une seule opération
    // atomique, même si plusieurs instances traitent le même compteur.
    const count = Number(await getRedisClient().eval(
      "#!lua flags=allow-key-locking\nlocal n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return n",
      [redisKey],
      [String(windowSec)]
    ));
    if (!Number.isFinite(count) || count < 1) {
      throw new Error("Compteur Redis invalide.");
    }
    return count <= limit;
  } catch (err) {
    console.error("[rate-limit] Redis indisponible:", err?.message || err);
    if (process.env.NODE_ENV === "production") return false;

    if (!global.rateLimitStore) global.rateLimitStore = new Map();
    const now = Date.now();
    const store = global.rateLimitStore;
    let record = store.get(scopedKey);
    if (!record || now >= record.resetTime) {
      record = { count: 0, resetTime: now + windowMs };
    }
    record.count += 1;
    store.set(scopedKey, record);
    return record.count <= limit;
  }
}
