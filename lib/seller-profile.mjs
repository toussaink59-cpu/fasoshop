// Validation de la qualification déclarative du vendeur à l'inscription.
// Les valeurs correspondent aux contraintes de la migration 050 (legal_entity_type, activity_nature).
const SELLER_LEGAL_TYPES = new Set(["individual", "company"]);
const SELLER_ACTIVITY_STATUSES = new Set(["non_professional", "professional"]);

export function isSellerLegalType(value) {
  return typeof value === "string" && SELLER_LEGAL_TYPES.has(value);
}

export function isSellerActivityStatus(value) {
  return typeof value === "string" && SELLER_ACTIVITY_STATUSES.has(value);
}

export function normalizeOptionalText(value, maxLength = 180) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned ? cleaned.slice(0, maxLength) : null;
}
