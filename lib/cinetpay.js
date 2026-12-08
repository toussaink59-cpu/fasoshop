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
    "Le service de paiement en ligne CinetPay n'est pas encore activé. Aucun paiement n'a été effectué. Contactez le support ou réessayez lorsque le service sera disponible."
  );
  // Ce stub n'effectue aucun appel réseau : aucun paiement ne peut avoir été accepté.
  error.safeToRetry = true;
  throw error;
}
