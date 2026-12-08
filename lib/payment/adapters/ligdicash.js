// lib/payment/adapters/ligdicash.js
/**
 * Adaptateur officiel LigdiCash — payin avec redirection.
 *
 * Variables requises :
 * - LIGDICASH_API_KEY
 * - LIGDICASH_API_TOKEN
 *
 * IMPORTANT :
 * - LigdiCash ne fournit pas de sandbox publique.
 * - Le callback n'est pas une preuve de paiement : il faut confirmer avec
 *   le token enregistré à la création.
 * - Le token de confirmation est conservé dans payments.provider_token
 *   ou sponsorship_requests.provider_token.
 */

import {
  getLigdicashTransactionId,
  getLigdicashConfirmedTransactionId,
} from "../ligdicash-protocol.mjs";

const CREATE_URL =
  "https://app.ligdicash.com/pay/v01/redirect/checkout-invoice/create";

const CONFIRM_URL =
  "https://app.ligdicash.com/pay/v01/redirect/checkout-invoice/confirm";

const REQUEST_TIMEOUT_MS = 20_000;

function getCredentials() {
  const apiKey = process.env.LIGDICASH_API_KEY;
  const apiToken = process.env.LIGDICASH_API_TOKEN;

  if (!apiKey || !apiToken) {
    const error = new Error(
      "Configuration LigdiCash incomplète : LIGDICASH_API_KEY et LIGDICASH_API_TOKEN sont requis."
    );
    error.safeToRetry = true;
    throw error;
  }

  return { apiKey, apiToken };
}

function assertPublicHttpsUrl(value, label) {
  try {
    const url = new URL(String(value || ""));
    const isLocalHost =
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname.endsWith(".local");

    if (url.protocol !== "https:" || isLocalHost) {
      throw new Error();
    }
    return url.toString();
  } catch {
    const error = new Error(`${label} LigdiCash doit être une URL HTTPS publique.`);
    error.safeToRetry = true;
    throw error;
  }
}

function getPhoneForLigdiCash(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";

  if (digits.startsWith("00226") && digits.length === 13) {
    return digits.slice(2);
  }
  if (digits.length === 8) {
    return `226${digits}`;
  }
  return digits;
}

function getCustomerNameParts(fullName) {
  const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || "",
    lastName: parts.slice(1).join(" "),
  };
}

function assertPaymentUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.hostname !== "app.ligdicash.com") {
      throw new Error("URL de paiement LigdiCash inattendue.");
    }
    return url.toString();
  } catch {
    throw new Error("LigdiCash n'a pas retourné une URL de paiement HTTPS valide.");
  }
}

async function readJsonResponse(response, operation) {
  const raw = await response.text();
  let data;

  try {
    data = JSON.parse(raw);
  } catch {
    const error = new Error(`Réponse LigdiCash illisible pendant ${operation} (HTTP ${response.status}).`);
    error.safeToRetry = false;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(
      `LigdiCash ${operation} refusé (HTTP ${response.status}).`
    );
    // Une réponse HTTP 4xx est un refus explicite. 5xx/réseau reste ambigu.
    error.safeToRetry = response.status >= 400 && response.status < 500;
    throw error;
  }

  return data;
}

export async function initiateLigdicash({
  transactionId,
  amount,
  description,
  customerPhoneNumber,
  customerFullName,
  customerFirstName,
  customerLastName,
  customerEmail,
  notifyUrl,
  returnUrl,
  cancelUrl,
  orderId,
}) {
  const { apiKey, apiToken } = getCredentials();
  const cleanTransactionId = String(transactionId || "").trim();
  const numericAmount = Number(amount);

  if (!cleanTransactionId || cleanTransactionId.length > 200) {
    const error = new Error("Identifiant de transaction LigdiCash invalide.");
    error.safeToRetry = true;
    throw error;
  }

  if (!Number.isSafeInteger(Math.round(numericAmount)) || numericAmount <= 0) {
    const error = new Error("Montant LigdiCash invalide.");
    error.safeToRetry = true;
    throw error;
  }

  if (!notifyUrl || !returnUrl) {
    const error = new Error("URL callback/retour LigdiCash manquante.");
    error.safeToRetry = true;
    throw error;
  }

  const callbackUrl = assertPublicHttpsUrl(notifyUrl, "callback_url");
  const safeReturnUrl = assertPublicHttpsUrl(returnUrl, "return_url");
  const safeCancelUrl = cancelUrl
    ? assertPublicHttpsUrl(cancelUrl, "cancel_url")
    : safeReturnUrl;
  const returnOrigin = new URL(safeReturnUrl).origin;
  const websiteUrl = assertPublicHttpsUrl(
    process.env.LIGDICASH_STORE_WEBSITE_URL || returnOrigin,
    "website_url"
  );
  const phone = getPhoneForLigdiCash(customerPhoneNumber);
  const fallbackName = getCustomerNameParts(customerFullName);
  const firstName = String(customerFirstName || fallbackName.firstName).slice(0, 100);
  const lastName = String(customerLastName || fallbackName.lastName).slice(0, 100);
  const cleanDescription = String(description || `Commande KIMOXA ${cleanTransactionId}`).slice(0, 250);
  const totalAmount = Math.round(numericAmount);

  const payload = {
    commande: {
      invoice: {
        items: [{
          name: cleanDescription.slice(0, 120),
          description: cleanDescription,
          quantity: 1,
          unit_price: totalAmount,
          total_price: totalAmount,
        }],
        total_amount: totalAmount,
        devise: "XOF",
        description: cleanDescription,
        customer: phone,
        customer_firstname: firstName,
        customer_lastname: lastName,
        customer_email: String(customerEmail || "").slice(0, 200),
        external_id: cleanTransactionId,
      },
      store: {
        name: "KIMOXA",
        website_url: websiteUrl,
      },
      actions: {
        cancel_url: safeCancelUrl,
        return_url: safeReturnUrl,
        callback_url: callbackUrl,
      },
      custom_data: {
        transaction_id: cleanTransactionId,
      },
    },
  };

  let response;
  try {
    response = await fetch(CREATE_URL, {
      method: "POST",
      headers: {
        Apikey: apiKey,
        Authorization: `Bearer ${apiToken}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error("Aucune réponse réseau de LigdiCash lors de l'initialisation.");
    error.safeToRetry = false;
    error.cause = cause;
    throw error;
  }

  const data = await readJsonResponse(response, "initiation");

  if (data?.response_code !== "00") {
    const error = new Error(
      `LigdiCash a refusé l'initialisation (code ${String(data?.response_code || "inconnu")}).`
    );
    // Code d'API autre que 00 : la facture n'a pas été créée avec succès.
    error.safeToRetry = true;
    throw error;
  }

  const providerToken = String(data?.token || "").trim();
  if (!providerToken) {
    const error = new Error(
      "LigdiCash a accepté la requête sans retourner de token de confirmation."
    );
    error.safeToRetry = false;
    throw error;
  }

  const paymentUrl = assertPaymentUrl(data?.response_text);

  return {
    paymentUrl,
    providerData: {
      provider: "ligdicash",
      transactionId: cleanTransactionId,
      providerToken,
      amount: totalAmount,
      responseCode: data.response_code,
      initiatedAt: new Date().toISOString(),
    },
  };
}

/**
 * La notification publique ne fait qu'indiquer l'identifiant marchand.
 * Le statut réel et le montant doivent provenir de l'endpoint confirm.
 */
export async function parseLigdicashEvent(body) {
  return {
    transactionId: getLigdicashTransactionId(body),
    status: "unknown",
    amount: null,
    raw: body,
  };
}

export async function confirmLigdicashPayment({ providerToken }) {
  const { apiKey, apiToken } = getCredentials();
  const token = String(providerToken || "").trim();

  if (!token) {
    throw new Error("Token de confirmation LigdiCash absent de la base.");
  }

  const url = new URL(CONFIRM_URL);
  url.searchParams.set("invoiceToken", token);

  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        Apikey: apiKey,
        Authorization: `Bearer ${apiToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error("Impossible de joindre LigdiCash pour confirmer le paiement.");
    error.cause = cause;
    throw error;
  }

  const data = await readJsonResponse(response, "confirmation");

  if (data?.response_code !== "00") {
    throw new Error(
      `LigdiCash n'a pas pu confirmer la transaction (code ${String(data?.response_code || "inconnu")}).`
    );
  }

  const status = String(data?.status || "").trim().toLowerCase();
  if (!["completed", "pending", "notcompleted"].includes(status)) {
    throw new Error("LigdiCash a retourné un statut de confirmation inconnu.");
  }

  const confirmedAmount = Number(data?.amount ?? data?.montant);
  if (!Number.isFinite(confirmedAmount) || confirmedAmount <= 0) {
    throw new Error("Le montant de confirmation LigdiCash est absent ou invalide.");
  }

  return {
    status,
    amount: confirmedAmount,
    transactionId: getLigdicashConfirmedTransactionId(data),
    requestId: data?.request_id ? String(data.request_id) : null,
    raw: data,
  };
}
