import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";

const MIN_WITHDRAWAL_FCFA = 1000;

async function getVendor(request, isWrite = false) {
  const user = await getCurrentUser();
  if (!user || user.role !== "vendor") {
    return { error: Response.json({ error: "Accès réservé aux vendeurs." }, { status: 401 }) };
  }
  const ipAllowed = await rateLimit(`payout-request:ip:${clientKey(request)}`, {
    limit: isWrite ? 10 : 30,
    windowMs: isWrite ? 15 * 60_000 : 60_000,
  });
  const userAllowed = await rateLimit(`payout-request:user:${user.id}`, {
    limit: isWrite ? 3 : 60,
    windowMs: isWrite ? 60 * 60_000 : 60_000,
  });
  if (!ipAllowed || !userAllowed) {
    return { error: Response.json({ error: "Trop de demandes. Réessayez plus tard." }, { status: 429 }) };
  }
  return { user };
}

export async function GET(request) {
  const auth = await getVendor(request, false);
  if (auth.error) return auth.error;

  try {
    const [shop] = await sql`
      SELECT id FROM shops WHERE vendor_id = ${auth.user.id} LIMIT 1
    `;
    if (!shop) return Response.json({ requests: [] });

    const requests = await sql`
      SELECT id, amount, status, created_at, admin_notes, processed_at
      FROM payout_requests
      WHERE shop_id = ${shop.id}
      ORDER BY created_at DESC
      LIMIT 20
    `;
    return Response.json({ requests });
  } catch (err) {
    console.error("[payout-requests GET]", err?.message || err);
    return Response.json({ error: "Impossible de charger les demandes." }, { status: 500 });
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  }
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4 * 1024) {
    return Response.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  const auth = await getVendor(request, true);
  if (auth.error) return auth.error;

  try {
    // Le navigateur n'envoie aucun montant. Toute valeur éventuelle du corps
    // est ignorée : le serveur détermine les ventes et le solde à retirer.
    const result = await sql.begin(async (tx) => {
      const [shop] = await tx`
        SELECT id, status, mobile_money_number,
               COALESCE(mobile_money_provider, mobile_money_operator) AS mobile_money_provider
        FROM shops
        WHERE vendor_id = ${auth.user.id}
        FOR UPDATE
      `;
      if (!shop) throw Object.assign(new Error("Boutique introuvable."), { code: "shop_missing" });
      if (shop.status !== "active") {
        throw Object.assign(new Error("Votre boutique doit être approuvée pour demander un retrait."), { code: "shop_unverified" });
      }
      if (!shop.mobile_money_number || !shop.mobile_money_provider) {
        throw Object.assign(new Error("Configurez et vérifiez votre moyen de paiement dans votre compte vendeur."), { code: "payment_method_missing" });
      }

      const [existing] = await tx`
        SELECT id FROM payout_requests
        WHERE shop_id = ${shop.id} AND status IN ('pending', 'approved')
        LIMIT 1
        FOR UPDATE
      `;
      if (existing) {
        throw Object.assign(new Error("Une demande de retrait est déjà en cours."), { code: "request_pending" });
      }

      // Les écritures doivent correspondre à une commande payée et livrée,
      // à une confirmation de livraison pour cette boutique et à un paiement
      // fournisseur effectivement confirmé.
      const eligibleLedgers = await tx`
        SELECT l.id, l.payout_amount
        FROM shop_commission_ledger l
        JOIN orders o ON o.id = l.order_id
        WHERE l.shop_id = ${shop.id}
          AND l.payout_status = 'released'
          AND l.delivery_status = 'delivered'
          AND l.payout_request_id IS NULL
          AND o.payment_status = 'paid'
          AND o.status <> 'cancelled'
          AND COALESCE(o.dispute_open, FALSE) = FALSE
          AND NOT EXISTS (
            SELECT 1 FROM order_return_requests rr
            WHERE rr.order_id = l.order_id AND rr.shop_id = l.shop_id
              AND rr.status IN ('submitted', 'under_review', 'accepted')
          )
          AND EXISTS (
            SELECT 1
            FROM payments p
            WHERE p.order_id = o.id
              AND p.status = 'success'
          )
        ORDER BY l.id
        FOR UPDATE OF l
      `;

      const amount = Math.round(eligibleLedgers.reduce(
        (sum, row) => sum + Number(row.payout_amount || 0),
        0
      ));
      if (!Number.isSafeInteger(amount) || amount < MIN_WITHDRAWAL_FCFA) {
        throw Object.assign(
          new Error(`Aucun solde éligible suffisant. Le minimum est de ${MIN_WITHDRAWAL_FCFA.toLocaleString("fr-FR")} FCFA. Seules les ventes payées et livrées sont prises en compte.`),
          { code: "insufficient_balance" }
        );
      }
      if (amount > 2_147_483_647) {
        throw Object.assign(new Error("Le montant dépasse la limite de traitement."), { code: "amount_too_large" });
      }

      const [created] = await tx`
        INSERT INTO payout_requests (shop_id, amount, status, created_at)
        VALUES (${shop.id}, ${amount}, 'pending', NOW())
        RETURNING id, amount, status, created_at
      `;
      const ledgerIds = eligibleLedgers.map((row) => Number(row.id));
      const reserved = await tx`
        UPDATE shop_commission_ledger
        SET payout_request_id = ${created.id}
        WHERE id = ANY(${ledgerIds}::int[])
          AND payout_status = 'released'
          AND payout_request_id IS NULL
        RETURNING id
      `;
      if (reserved.length !== ledgerIds.length) {
        throw Object.assign(new Error("Le solde a changé pendant la demande. Réessayez."), { code: "balance_changed" });
      }

      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id)
        VALUES (${auth.user.id}, 'payout_request_created', 'payout_request', ${created.id})
      `.catch(() => {});

      return { request: created, reservedLedgerCount: reserved.length };
    });

    return Response.json({ success: true, ...result }, { status: 201 });
  } catch (err) {
    const code = err?.code;
    const status = code === "shop_missing" ? 404
      : code === "shop_unverified" || code === "payment_method_missing" ? 403
      : code === "request_pending" || code === "insufficient_balance" || code === "amount_too_large" || code === "balance_changed" ? 409
      : 500;
    if (status === 500) console.error("[payout-requests POST]", err?.message || err);
    return Response.json({
      error: status === 500 ? "Impossible de créer la demande de retrait." : err.message
    }, { status });
  }
}
