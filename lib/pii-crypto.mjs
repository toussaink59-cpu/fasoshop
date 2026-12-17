// Chiffrement applicatif (AES-256-GCM) des données d'identité sensibles.
// Format stocké : "enc:v1:<iv base64url>:<tag base64url>:<chiffré base64url>".
// La clé PII_ENCRYPTION_KEY (32 octets, hex 64 caractères ou base64) n'est jamais journalisée.
import crypto from "node:crypto";

const PREFIX = "enc:v1:";

function loadKey() {
  const raw = process.env.PII_ENCRYPTION_KEY;
  if (!raw) return null;
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw Object.assign(new Error("PII_ENCRYPTION_KEY invalide : 32 octets requis."), { code: "pii_key_invalid" });
  }
  return key;
}

export function isEncryptedValue(value) {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function piiEncryptionAvailable() {
  try { return loadKey() !== null; } catch { return false; }
}

// Quatre derniers caractères, seule partie affichable sans déchiffrer.
export function lastFour(value) {
  return String(value ?? "").trim().slice(-4) || null;
}

export function encryptPii(plain) {
  if (plain === null || plain === undefined || plain === "") return null;
  const key = loadKey();
  if (!key) {
    // Hors production (tests, développement) : stockage en clair toléré.
    // En production : refus, pour ne jamais écrire une pièce d'identité en clair.
    if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV === "production") {
      throw Object.assign(new Error("Chiffrement des données d'identité non configuré."), { code: "pii_key_missing" });
    }
    return String(plain);
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + [iv, tag, enc].map((b) => b.toString("base64url")).join(":");
}

// Tolérant : une valeur historique en clair est renvoyée telle quelle.
export function decryptPii(stored) {
  if (!isEncryptedValue(stored)) return stored ?? null;
  const key = loadKey();
  if (!key) throw Object.assign(new Error("Clé de chiffrement absente."), { code: "pii_key_missing" });
  const [iv, tag, enc] = stored.slice(PREFIX.length).split(":").map((p) => Buffer.from(p, "base64url"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}
