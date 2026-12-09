/**
 * Helpers purs pour le protocole payin redirect LigdiCash.
 * Aucun accès réseau ou base de données : testés avec des payloads JSON
 * et application/x-www-form-urlencoded.
 */

export function parseLigdicashCallbackBody(rawBody, contentType = "") {
  const raw = String(rawBody ?? "");
  let payload;

  if (String(contentType).toLowerCase().includes("application/json")) {
    payload = JSON.parse(raw);
  } else {
    const params = new URLSearchParams(raw);
    payload = Object.fromEntries(params.entries());

    if (typeof payload.custom_data === "string") {
      try {
        payload.custom_data = JSON.parse(payload.custom_data);
      } catch {
        payload.custom_data = [];
      }
    }
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Payload callback LigdiCash invalide.");
  }

  if (typeof payload.custom_data === "string") {
    try {
      payload.custom_data = JSON.parse(payload.custom_data);
    } catch {
      payload.custom_data = [];
    }
  }

  return payload;
}

export function getLigdicashTransactionId(payload) {
  const customData = Array.isArray(payload?.custom_data)
    ? payload.custom_data
    : [];

  const entry = customData.find(
    (item) => item?.keyof_customdata === "transaction_id"
  );

  const transactionId = String(entry?.valueof_customdata ?? "").trim();
  if (!transactionId || transactionId.length > 200) return null;

  return transactionId;
}

export function normalizeLigdicashStatus(value) {
  const status = String(value ?? "").trim().toLowerCase();

  if (status === "completed") return "success";
  if (status === "notcompleted") return "failed";
  if (status === "pending") return "pending";

  return "unknown";
}

export function getLigdicashConfirmedAmount(result) {
  const raw = result?.amount ?? result?.montant;
  const amount = Number(raw);

  if (raw === undefined || raw === null || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  return amount;
}
export function getLigdicashConfirmedTransactionId(result) {
  // Avec un seul custom_data transaction_id, external_id est censé reprendre
  // exactement cette référence. Le vérifier en priorité détecte un token lié
  // à une transaction différente.
  const externalId = String(result?.external_id ?? "").trim();
  if (externalId) return externalId;

  const customData = Array.isArray(result?.custom_data)
    ? result.custom_data
    : [];
  const entry = customData.find(
    (item) => item?.keyof_customdata === "transaction_id"
  );
  const customTransactionId = String(entry?.valueof_customdata ?? "").trim();
  return customTransactionId || null;
}
