import { createNotification } from "@/lib/notifications";
import sql from "@/lib/db";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { adminGuard } from "@/lib/adminAuth";
import { logger, generateRequestId } from "@/lib/logger";

const ALLOWED_PAYMENT_METHODS = new Set([
  "orange_money",
  "moov_money",
  "bank_transfer",
  "cash",
]);

function cleanReference(value) {
  return String(value || "").trim().replace(/[^a-zA-Z0-9._:/-]/g, "").slice(0, 100);
}

function cleanNotes(value) {
  return typeof value === "string"
    ? value.replace(/[<>\x00-\x1F]/g, " ").trim().slice(0, 500)
    : "";
}

export async function POST(request, { params }) {
  const requestId = generateRequestId();
  const startedAt = Date.now();

  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  const userId = request.headers.get("x-user-id");
  const userRole = request.headers.get("x-user-role");
  if (!userId || userRole !== "admin") {
    return Response.json({ error: "Accès refusé." }, { status: 403 });
  }

  const ip = clientKey(request);
  const ipAllowed = await rateLimit(`admin-payout:ip:${ip}`, { limit: 5, windowMs: 60_000 });
  const adminAllowed = await rateLimit(`admin-payout:user:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!ipAllowed || !adminAllowed) {
    return Response.json({ error: "Trop d'opérations financières. Réessayez dans une minute." }, { status: 429 });
  }

  try {
    const { id } = await params;
    const ledgerId = Number(id);
    if (!Number.isSafeInteger(ledgerId) || ledgerId <= 0) {
      return Response.json({ error: "Payout invalide." }, { status: 400 });
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 8 * 1024) {
      return Response.json({ error: "Requête trop volumineuse." }, { status: 413 });
    }

    const body = await request.json().catch(() => null);
    if (!body || body.mode === "auto") {
      return Response.json({ error: "Seul le paiement manuel est autorisé." }, { status: 400 });
    }

    const amountPaid = Number(body.amountPaid);
    const paymentMethod = String(body.paymentMethod || "").toLowerCase();
    const transactionReference = cleanReference(body.transactionReference);
    const notes = cleanNotes(body.notes);

    if (!Number.isSafeInteger(amountPaid) || amountPaid <= 0) {
      return Response.json({ error: "Le montant payé doit être un nombre entier en FCFA." }, { status: 400 });
    }
    if (!ALLOWED_PAYMENT_METHODS.has(paymentMethod)) {
      return Response.json({ error: "Méthode de paiement invalide." }, { status: 400 });
    }
    if (transactionReference.length < 5) {
      return Response.json({ error: "Référence de transaction requise (5 caractères minimum)." }, { status: 400 });
    }

    const [admin] = await sql`
      SELECT id, role, status FROM users WHERE id = ${userId}
    `;
    if (!admin || admin.role !== "admin" || admin.status === "suspended") {
      return Response.json({ error: "Accès refusé." }, { status: 403 });
    }

    const result = await sql.begin(async (tx) => {
      const [ledger] = await tx`
        SELECT id, order_id, shop_id, payout_amount, payout_status,
               delivery_status, payout_request_id
        FROM shop_commission_ledger
        WHERE id = ${ledgerId}
        FOR UPDATE
      `;
      if (!ledger) throw Object.assign(new Error("Payout introuvable."), { code: "not_found" });
      if (ledger.payout_status !== "released" || ledger.delivery_status !== "delivered") {
        throw Object.assign(new Error("Cette vente n'est pas éligible au retrait."), { code: "not_released" });
      }
      if (!ledger.payout_request_id) {
        throw Object.assign(new Error("Aucune demande de retrait ne réserve cette vente."), { code: "not_requested" });
      }

      const [withdrawal] = await tx`
        SELECT id, shop_id, amount, status
        FROM payout_requests
        WHERE id = ${ledger.payout_request_id}
          AND shop_id = ${ledger.shop_id}
        FOR UPDATE
      `;
      if (!withdrawal || !["pending", "approved"].includes(withdrawal.status)) {
        throw Object.assign(new Error("La demande de retrait n'est plus active."), { code: "request_inactive" });
      }

      const [requestTotals] = await tx`
        SELECT COALESCE(ROUND(SUM(payout_amount)), 0)::int AS total,
               COUNT(*)::int AS ledger_count
        FROM shop_commission_ledger
        WHERE payout_request_id = ${withdrawal.id}
      `;
      if (Number(requestTotals?.total || 0) !== Number(withdrawal.amount) || Number(requestTotals?.ledger_count || 0) < 1) {
        throw Object.assign(new Error("Le total réservé ne correspond plus au montant de la demande. Vérification administrative requise."), { code: "request_mismatch" });
      }

      const [order] = await tx`
        SELECT o.id, o.payment_status
        FROM orders o
        WHERE o.id = ${ledger.order_id}
          AND o.payment_status = 'paid'
          AND o.status <> 'cancelled'
          AND COALESCE(o.dispute_open, FALSE) = FALSE
          AND EXISTS (
            SELECT 1 FROM payments p
            WHERE p.order_id = o.id AND p.status = 'success'
          )
        FOR UPDATE
      `;
      if (!order) {
        throw Object.assign(new Error("Le paiement de la vente n'est pas confirmé."), { code: "payment_unverified" });
      }

      // Une demande de retour active gèle le versement, même si le solde a déjà été libéré.
      const [activeReturn] = await tx`
        SELECT id FROM order_return_requests
        WHERE order_id = ${ledger.order_id} AND shop_id = ${ledger.shop_id}
          AND status IN ('submitted', 'under_review', 'accepted')
        LIMIT 1
        FOR SHARE
      `;
      if (activeReturn) {
        throw Object.assign(new Error("Une demande de retour est en cours pour cette vente : le versement est suspendu jusqu'à son traitement."), { code: "return_open" });
      }

      const expectedAmount = Math.round(Number(ledger.payout_amount));
      if (!Number.isSafeInteger(expectedAmount) || amountPaid !== expectedAmount) {
        throw Object.assign(new Error(`Montant incorrect. Le montant exact à payer est de ${expectedAmount.toLocaleString("fr-FR")} FCFA.`), { code: "amount_mismatch" });
      }

      // Sérialise la vérification de référence et empêche sa réutilisation.
      await tx`
        SELECT pg_advisory_xact_lock(hashtext('admin-payout-reference'), hashtext(${transactionReference}))
      `;
      const [duplicateReference] = await tx`
        SELECT id FROM admin_payout_transactions
        WHERE transaction_reference = ${transactionReference}
        LIMIT 1
      `;
      if (duplicateReference) {
        throw Object.assign(new Error("Cette référence de transaction a déjà été utilisée."), { code: "duplicate_reference" });
      }

      const [updatedLedger] = await tx`
        UPDATE shop_commission_ledger
        SET payout_status = 'paid', payout_paid_at = NOW()
        WHERE id = ${ledgerId}
          AND payout_status = 'released'
          AND payout_request_id = ${withdrawal.id}
        RETURNING id, shop_id, payout_amount
      `;
      if (!updatedLedger) {
        throw Object.assign(new Error("Cette ligne a déjà été traitée."), { code: "already_paid" });
      }

      await tx`
        INSERT INTO admin_payout_transactions
          (ledger_id, admin_id, amount_paid, payment_method, transaction_reference, notes, ip_address)
        VALUES
          (${ledgerId}, ${userId}, ${amountPaid}, ${paymentMethod},
           ${transactionReference}, ${notes || null}, ${ip})
      `;

      const [remaining] = await tx`
        SELECT COUNT(*)::int AS count
        FROM shop_commission_ledger
        WHERE payout_request_id = ${withdrawal.id}
          AND payout_status <> 'paid'
      `;
      const completed = Number(remaining?.count || 0) === 0;
      if (completed) {
        await tx`
          UPDATE payout_requests
          SET status = 'paid', processed_at = NOW(), processed_by = ${userId}
          WHERE id = ${withdrawal.id}
            AND status IN ('pending', 'approved')
        `;
      }

      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address)
        VALUES (${userId}, 'payout_paid_manual', 'payout_request', ${withdrawal.id}, ${ip})
      `.catch(() => {});

      return {
        shopId: ledger.shop_id,
        requestId: withdrawal.id,
        ledgerId: ledger.id,
        amount: amountPaid,
        completed,
      };
    });

    try {
      const [vendor] = await sql`
        SELECT u.id
        FROM users u JOIN shops s ON s.vendor_id = u.id
        WHERE s.id = ${result.shopId}
        LIMIT 1
      `;
      if (vendor) {
        await createNotification({
          userId: vendor.id,
          type: "payout_paid",
          title: "Versement effectué",
          body: `${result.amount.toLocaleString("fr-FR")} FCFA ont été versés. ${result.completed ? "Votre demande est entièrement traitée." : "Le traitement de votre demande continue."}`,
          link: "/vendor/revenue",
          data: { payoutRequestId: result.requestId, ledgerId: result.ledgerId },
        });
      }
    } catch (notificationError) {
      console.error("[admin payout] notification:", notificationError?.message || notificationError);
    }

    logger.info("Manual vendor payout completed", {
      route: "/api/admin/payouts/[id]",
      method: "POST",
      request_id: requestId,
      admin_id: userId,
      payout_request_id: result.requestId,
      duration_ms: Date.now() - startedAt,
    });

    return Response.json({ ok: true, payout: { reference: transactionReference }, requestCompleted: result.completed });
  } catch (err) {
    logger.warn("Manual vendor payout rejected", {
      route: "/api/admin/payouts/[id]",
      method: "POST",
      request_id: requestId,
      admin_id: userId,
      code: err?.code || "error",
      duration_ms: Date.now() - startedAt,
    });
    const status = ["not_found"].includes(err?.code) ? 404
      : ["not_released", "not_requested", "request_inactive", "payment_unverified", "amount_mismatch", "duplicate_reference", "already_paid", "request_mismatch", "return_open"].includes(err?.code) ? 409
      : 400;
    return Response.json({ error: err?.message || "Impossible de traiter le paiement." }, { status });
  }
}
