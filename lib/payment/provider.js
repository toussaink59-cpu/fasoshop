// lib/payment/provider.js
/**
 * Interface unique pour tous les fournisseurs de paiement.
 * Permet de switcher entre Ligdicash / CinetPay / Sandbox en changeant
 * UNE seule variable d'environnement : PAYMENT_PROVIDER
 *
 * Contrat commun :
 * - initiate(params) → { paymentUrl, providerData }
 * - parseWebhookEvent(body) → { transactionId, status, amount, raw }
 *
 * Fournisseurs à callback signé : verifyWebhookSignature(rawBody, signature).
 * LigdiCash : pas de signature callback ; confirmPayment({ providerToken })
 * doit interroger l'API officielle avant toute transition financière.
 */

import { initiateLigdicash, parseLigdicashEvent, confirmLigdicashPayment } from "./adapters/ligdicash";
import { initiateCinetPay, verifyCinetPaySignature, parseCinetPayEvent } from "./adapters/cinetpay";
import { initiateSandbox, verifySandboxSignature, parseSandboxEvent } from "./adapters/sandbox";

const PROVIDERS = {
  ligdicash: {
    initiate: initiateLigdicash,
    parseWebhookEvent: parseLigdicashEvent,
    confirmPayment: confirmLigdicashPayment,
  },
  cinetpay: {
    initiate: initiateCinetPay,
    verifyWebhookSignature: verifyCinetPaySignature,
    parseWebhookEvent: parseCinetPayEvent,
  },
  sandbox: {
    initiate: initiateSandbox,
    verifyWebhookSignature: verifySandboxSignature,
    parseWebhookEvent: parseSandboxEvent,
  },
};

/**
 * Retourne l'adaptateur explicitement sélectionné par PAYMENT_PROVIDER.
 * Aucun fournisseur n'est choisi implicitement.
 */
export function getProvider() {
  const raw = process.env.PAYMENT_PROVIDER;
  if (!raw) {
    throw new Error("PAYMENT_PROVIDER manquant : variable d'environnement obligatoire");
  }
  const name = raw.toLowerCase();
  // Sandbox autorisée uniquement en développement local ou sur une Preview Vercel
  // explicitement activée. Une déploiement Production réel reste toujours bloqué.
  if (name === "sandbox" && process.env.NODE_ENV === "production") {
    const previewSandboxEnabled =
      process.env.VERCEL_ENV === "preview" &&
      process.env.ALLOW_SANDBOX_SIMULATION === "1";
    if (!previewSandboxEnabled) {
      throw new Error("Sandbox interdite hors d'une Preview explicitement activée");
    }
  }
  const adapter = PROVIDERS[name];
  if (!adapter) {
    throw new Error(`Fournisseur de paiement inconnu : ${name}`);
  }
  return { name, adapter };
}
