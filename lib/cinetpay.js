// Intégration CinetPay — stub temporaire en attendant le branchement réel.
// Une fois les identifiants CinetPay disponibles, remplacez cette fonction
// par un véritable appel à l'API CinetPay (https://docs.cinetpay.com).

export async function initiatePayment({
  transactionId,
  amount,
  description,
  customerPhoneNumber,
  notifyUrl,
  returnUrl,
}) {
  const error = new Error(
    "Le prestataire de paiement en ligne n'est pas encore configuré. Aucun paiement n'a été engagé ; veuillez réessayer ultérieurement."
  );
  // Ce stub n'effectue aucun appel réseau : aucun paiement ne peut avoir été accepté.
  error.safeToRetry = true;
  throw error;
}
