// Versions des documents présentés à l'inscription.
// Incrémenter la version à chaque évolution substantielle nécessitant une nouvelle acceptation.
export const LEGAL_DOCUMENT_VERSIONS = Object.freeze({
  cgu: "0.2",
  cgv: "0.2",
  privacy_policy: "0.2",
  seller_financial_terms: "0.2",
});

export const LEGAL_DOCUMENT_PATHS = Object.freeze({
  cgu: "/cgu",
  cgv: "/cgv",
  privacy_policy: "/politique-confidentialite",
  seller_financial_terms: "/conditions-financieres-vendeur",
});

export function getRequiredLegalDocuments(role) {
  const keys = ["cgu", "cgv", "privacy_policy"];
  if (role === "vendor") keys.push("seller_financial_terms");
  return keys.map((key) => ({
    key,
    version: LEGAL_DOCUMENT_VERSIONS[key],
    path: LEGAL_DOCUMENT_PATHS[key],
  }));
}

export function hasRequiredLegalAcceptances(role, acceptances) {
  if (!Array.isArray(acceptances)) return false;
  const required = getRequiredLegalDocuments(role);
  if (acceptances.length !== required.length) return false;

  const supplied = new Map();
  for (const item of acceptances) {
    if (!item || typeof item.key !== "string" || typeof item.version !== "string") return false;
    if (supplied.has(item.key)) return false;
    supplied.set(item.key, item.version);
  }

  return required.every((item) => supplied.get(item.key) === item.version);
}
