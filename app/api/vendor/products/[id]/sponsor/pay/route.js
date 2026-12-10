import sql from "@/lib/db";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { getProvider } from "@/lib/payment/provider";
import { isProviderInitiationFailureRetryable } from "@/lib/payment/financial-guards.mjs";
import { getSponsorPack } from "@/lib/sponsorship";

// POST /api/vendor/products/[id]/sponsor/pay
// Initie le paiement Ligdicash/CinetPay pour un pack de sponsoring.
// body: { durationDays, phone }
export async function POST(request, { params }) {
  if (!sameOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const userId = request.headers.get("x-user-id");
  const { id: productId } = await params;
  if (!userId) return Response.json({ error: "Connexion requise." }, { status: 401 });

  const key = `sponsor-pay:${userId}:${clientKey(request)}`;
  if (!(await rateLimit(key, { limit: 3, windowMs: 60_000 }))) {
    return Response.json({ error: "Trop de tentatives. Réessayez dans une minute." }, { status: 429 });
  }

  try {
    const { durationDays, phone } = await request.json().catch(() => ({}));
    const pack = getSponsorPack(durationDays);
    if (!pack) return Response.json({ error: "Pack de sponsoring invalide." }, { status: 400 });
    if (!phone || phone.length < 8) return Response.json({ error: "Numéro de téléphone invalide." }, { status: 400 });

    const [product] = await sql`
      SELECT p.id, p.name, p.is_sponsored, p.sponsored_until,
             s.id AS shop_id, s.vendor_id,
             u.full_name AS vendor_full_name, u.email AS vendor_email
      FROM products p
      JOIN shops s ON s.id = p.shop_id
      JOIN users u ON u.id = s.vendor_id
      WHERE p.id = ${productId}
    `;
    if (!product) return Response.json({ error: "Produit introuvable." }, { status: 404 });
    if (String(product.vendor_id) !== String(userId)) return Response.json({ error: "Ce produit n'appartient pas à votre boutique." }, { status: 403 });
    if (product.is_sponsored && product.sponsored_until && new Date(product.sponsored_until) > new Date()) {
      return Response.json({ error: "Ce produit est déjà sponsorisé." }, { status: 400 });
    }

    const [existing] = await sql`
      SELECT id FROM sponsorship_requests
      WHERE product_id = ${productId} AND status IN ('pending', 'paid', 'approved')
    `;
    if (existing) return Response.json({ error: "Une demande est déjà en cours pour ce produit." }, { status: 400 });

    const { name: providerName, adapter } = getProvider();
    const baseUrl = process.env.APP_BASE_URL || new URL(request.url).origin;

    const [inserted] = await sql`
      INSERT INTO sponsorship_requests (product_id, shop_id, status, duration_days, price_fcfa)
      VALUES (${productId}, ${product.shop_id}, 'pending', ${pack.durationDays}, ${pack.priceFcfa})
      RETURNING id
    `;
    // 🔒 Corrige un bug critique : le webhook (app/api/payments/[provider]/webhook/route.js)
    // n'active le sponsoring que si la ligne est encore au statut 'pending'
    // au moment du paiement confirmé (UPDATE ... WHERE status = 'pending').
    // Insérer directement en 'paid' ici faisait que cette condition ne
    // matchait jamais aucune ligne : le produit n'était donc JAMAIS
    // réellement sponsorisé, même après un paiement réussi et validé.

    const transactionId = `KMX-SPONSOR-${inserted.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Enregistrer l'identifiant avant l'appel réseau : un callback peut arriver
    // très rapidement après la création de facture.
    await sql`
      UPDATE sponsorship_requests
      SET payment_id = ${transactionId}
      WHERE id = ${inserted.id}
        AND status = 'pending'
    `;

    let initiation;
    try {
      initiation = await adapter.initiate({
        transactionId,
        amount: pack.priceFcfa,
        description: `Sponsoring Kimoxa ${pack.label} — ${product.name}`,
        customerPhoneNumber: phone,
        customerFullName: product.vendor_full_name,
        customerEmail: product.vendor_email,
        notifyUrl: `${baseUrl}/api/payments/${providerName}/webhook`,
        returnUrl: `${baseUrl}/vendor/dashboard?sponsor-paid=${inserted.id}`,
        cancelUrl: `${baseUrl}/vendor/dashboard?sponsor-cancelled=${inserted.id}`,
        orderId: null,
      });
    } catch (initiationError) {
      // Refus explicite : la demande est clôturée et le vendeur pourra
      // en créer une nouvelle après correction des identifiants/configuration.
      // Erreur réseau/5xx : conserver pending, car l'invoice peut exister
      // chez le fournisseur ; ne jamais lancer une deuxième facture à l'aveugle.
      if (isProviderInitiationFailureRetryable(initiationError)) {
        await sql`
          UPDATE sponsorship_requests
          SET status = 'rejected',
              admin_notes = COALESCE(admin_notes || ' | ', '') ||
                'Initialisation fournisseur refusée : ' ||
                ${String(initiationError?.message || "refus fournisseur").slice(0, 300)},
              reviewed_at = NOW()
          WHERE id = ${inserted.id}
            AND status = 'pending'
        `;
      }
      throw initiationError;
    }

    const { paymentUrl, providerData } = initiation;

    if (!paymentUrl) throw new Error("Le fournisseur n'a pas retourné d'URL de paiement.");

    const providerToken = providerData?.providerToken || null;
    if (providerName === "ligdicash" && !providerToken) {
      throw new Error("LigdiCash n'a pas retourné le token de confirmation requis.");
    }

    await sql`
      UPDATE sponsorship_requests
      SET provider_token = ${providerToken}
      WHERE id = ${inserted.id}
        AND payment_id = ${transactionId}
    `;

    return Response.json({ paymentUrl, provider: providerName, requestId: inserted.id });
  } catch (err) {
    console.error("[sponsor/pay] Erreur:", err);
    return Response.json({ error: err.message || "Erreur lors de l'initiation du paiement." }, { status: 500 });
  }
}
