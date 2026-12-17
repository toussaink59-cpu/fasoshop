// Chiffrement applicatif (AES-256-GCM) des données d'identité sensibles.
// Format stocké : "enc:v1:<iv base64url>:<tag base64url>:<chiffré base64url>".
// La clé PII_ENCRYPTION_KEY (32 octets, hex 64 caractères ou base64) n'est jamais journalisée.
import crypto from "node:crypto";

const PREFIX = "enc:v1:";

function keyError() {
  return Object.assign(new Error("PII_ENCRYPTION_KEY invalide : 32 octets requis."), { code: "pii_key_invalid" });
}

function loadKey() {
  const raw = String(process.env.PII_ENCRYPTION_KEY || "").trim();
  if (!raw) return null;

  let key;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, "hex");
  } else {
    // N'accepte que du base64 standard canonique, sans décodage permissif.
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(raw)) {
      throw keyError();
    }
    key = Buffer.from(raw, "base64");
    if (key.toString("base64") !== raw) throw keyError();
  }

  if (key.length !== 32) throw keyError();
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
    // En mode production, Preview et Production doivent tous deux refuser le clair.
    // Les environnements de développement et de test restent utilisables sans clé.
    if (process.env.NODE_ENV === "production") {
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

function decodeCipherPart(value, expectedLength, label) {
  if (!/^[A-Za-z0-9_-]+$/.test(value || "")) {
    throw Object.assign(new Error("Donnée chiffrée invalide."), { code: "pii_ciphertext_invalid", part: label });
  }
  const decoded = Buffer.from(value, "base64url");
  if (decoded.toString("base64url") !== value || (expectedLength && decoded.length !== expectedLength)) {
    throw Object.assign(new Error("Donnée chiffrée invalide."), { code: "pii_ciphertext_invalid", part: label });
  }
  return decoded;
}

// Les anciennes valeurs en clair restent lisibles pendant la migration progressive.
export function decryptPii(stored) {
  if (!isEncryptedValue(stored)) return stored ?? null;
  const key = loadKey();
  if (!key) throw Object.assign(new Error("Clé de chiffrement absente."), { code: "pii_key_missing" });

  const parts = stored.slice(PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw Object.assign(new Error("Donnée chiffrée invalide."), { code: "pii_ciphertext_invalid" });
  }
  const [ivPart, tagPart, encryptedPart] = parts;
  const iv = decodeCipherPart(ivPart, 12, "iv");
  const tag = decodeCipherPart(tagPart, 16, "tag");
  const encrypted = decodeCipherPart(encryptedPart, null, "ciphertext");
  if (encrypted.length === 0) {
    throw Object.assign(new Error("Donnée chiffrée invalide."), { code: "pii_ciphertext_invalid" });
  }

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
