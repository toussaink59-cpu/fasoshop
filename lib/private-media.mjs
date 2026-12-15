const IDENTITY_DOCUMENT_TYPES = new Set(["cni", "passeport", "permis"]);
const SELLER_LEGAL_TYPES = new Set(["individual", "company"]);
const SELLER_ACTIVITY_STATUSES = new Set(["non_professional", "professional"]);

export function isPrivateMediaEnabled(env = process.env) {
  return env.KIMOXA_PRIVATE_MEDIA_ENABLED === "1"
    && typeof env.BLOB_READ_WRITE_TOKEN === "string"
    && env.BLOB_READ_WRITE_TOKEN.length > 0;
}

export function isIdentityDocumentType(value) {
  return typeof value === "string" && IDENTITY_DOCUMENT_TYPES.has(value);
}

export function isSellerLegalType(value) {
  return typeof value === "string" && SELLER_LEGAL_TYPES.has(value);
}

export function isSellerActivityStatus(value) {
  return typeof value === "string" && SELLER_ACTIVITY_STATUSES.has(value);
}

export function normalizeOptionalText(value, maxLength = 180) {
  if (value == null) return null;
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLength);
}
