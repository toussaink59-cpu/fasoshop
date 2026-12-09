import sql from "@/lib/db";
import { isValidCronAuth } from "@/lib/cronAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CALLBACK_PATH = "/api/payments/ligdicash/webhook";
const CALLBACK_TIMEOUT_MS = 25_000;

function getWebhookCallback(transactionId) {
  return {
    custom_data: [
      {
        keyof_customdata: "transaction_id",
        valueof_customdata: transactionId,
      },
    ],
  };
}

async function invokeLigdiCashWebhook(origin, transactionId) {
  try {
    const response = await fetch(new URL(CALLBACK_PATH, origin), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(getWebhookCallback(transactionId)),
      signal: AbortSignal.timeout(CALLBACK_TIMEOUT_MS),
      cache: "no-store",
    });

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      return { transactionId, outcome: "retry", httpStatus: response.status };
    }

    if (payload.manualReviewRequired) {
      return { transactionId, outcome: "manual_review" };
    }
    if (payload.status === "success" || payload.status === "approved") {
      return { transactionId, outcome: "confirmed" };
    }
    if (payload.status === "failed" || payload.status === "rejected") {
      return { transactionId, outcome: "failed" };
    }
    if (payload.status === "pending") {
      return { transactionId, outcome: "pending" };
    }
    if (payload.ignored || payload.alreadyProcessed) {
      return { transactionId, outcome: "ignored" };
    }

    return { transactionId, outcome: "accepted" };
  } catch (error) {
    console.error("[cron/reconcile-ligdicash] callback invocation failed", {
      transaction_suffix: String(transactionId).slice(-12),
      error: error?.message || "network_error",
    });
    return { transactionId, outcome: "retry" };
  }
}

async function reserveDuePayments() {
  return sql`
    WITH due AS (
      SELECT id
      FROM payments
      WHERE provider = 'ligdicash'
        AND status = 'initiated'
        AND provider_token IS NOT NULL
        AND provider_reconciliation_paused_at IS NULL
        AND created_at <= NOW() - INTERVAL '2 minutes'
        AND (
          provider_last_checked_at IS NULL
          OR provider_last_checked_at <= CASE
            WHEN created_at > NOW() - INTERVAL '1 hour'
              THEN NOW() - INTERVAL '5 minutes'
            WHEN created_at > NOW() - INTERVAL '24 hours'
              THEN NOW() - INTERVAL '30 minutes'
            ELSE NOW() - INTERVAL '24 hours'
          END
        )
      ORDER BY COALESCE(provider_last_checked_at, created_at), id
      LIMIT 5
      FOR UPDATE SKIP LOCKED
    )
    UPDATE payments p
    SET provider_last_checked_at = NOW(),
        updated_at = NOW()
    FROM due
    WHERE p.id = due.id
    RETURNING p.transaction_id
  `;
}

async function reserveDueSponsorships() {
  return sql`
    WITH due AS (
      SELECT id
      FROM sponsorship_requests
      WHERE status = 'pending'
        AND payment_id IS NOT NULL
        AND provider_token IS NOT NULL
        AND provider_reconciliation_paused_at IS NULL
        AND requested_at <= NOW() - INTERVAL '2 minutes'
        AND (
          provider_last_checked_at IS NULL
          OR provider_last_checked_at <= CASE
            WHEN requested_at > NOW() - INTERVAL '1 hour'
              THEN NOW() - INTERVAL '5 minutes'
            WHEN requested_at > NOW() - INTERVAL '24 hours'
              THEN NOW() - INTERVAL '30 minutes'
            ELSE NOW() - INTERVAL '24 hours'
          END
        )
      ORDER BY COALESCE(provider_last_checked_at, requested_at), id
      LIMIT 5
      FOR UPDATE SKIP LOCKED
    )
    UPDATE sponsorship_requests sr
    SET provider_last_checked_at = NOW()
    FROM due
    WHERE sr.id = due.id
    RETURNING sr.payment_id AS transaction_id
  `;
}

async function runReconciliation(request) {
  if (!isValidCronAuth(request)) {
    if (!process.env.CRON_SECRET) {
      console.error("[cron] CRON_SECRET non defini - refus");
    }
    return Response.json({ error: "Non autorise." }, { status: 401 });
  }

  // Cette tâche est inactive tant que le fournisseur réel n'est pas sélectionné.
  // La Sandbox KIMOXA n'est pas une sandbox LigdiCash.
  if (String(process.env.PAYMENT_PROVIDER || "").toLowerCase() !== "ligdicash") {
    return Response.json({
      ok: true,
      skipped: true,
      reason: "ligdicash_provider_not_active",
    });
  }

  try {
    const [payments, sponsorships] = await Promise.all([
      reserveDuePayments(),
      reserveDueSponsorships(),
    ]);

    const transactions = [
      ...payments.map((row) => ({ transactionId: row.transaction_id, kind: "payment" })),
      ...sponsorships.map((row) => ({ transactionId: row.transaction_id, kind: "sponsorship" })),
    ];

    if (transactions.length === 0) {
      return Response.json({ ok: true, checked: 0, outcomes: {} });
    }

    // L'endpoint webhook est l'unique chemin de traitement métier : il relit
    // le token, appelle confirm, vérifie l'identifiant/le montant, puis applique
    // les transitions financières sous verrou. Le Cron ne modifie jamais le
    // statut financier lui-même.
    const origin = new URL(request.url).origin;
    const results = await Promise.all(
      transactions.map(async (transaction) => {
        const result = await invokeLigdiCashWebhook(origin, transaction.transactionId);
        if (result.outcome === "manual_review") {
          if (transaction.kind === "payment") {
            await sql`
              UPDATE payments
              SET provider_reconciliation_paused_at = NOW()
              WHERE transaction_id = ${transaction.transactionId}
                AND provider = 'ligdicash'
                AND status = 'initiated'
            `;
          } else {
            await sql`
              UPDATE sponsorship_requests
              SET provider_reconciliation_paused_at = NOW()
              WHERE payment_id = ${transaction.transactionId}
                AND status = 'pending'
            `;
          }
        }
        return result;
      })
    );

    const outcomes = results.reduce((counts, result) => {
      counts[result.outcome] = (counts[result.outcome] || 0) + 1;
      return counts;
    }, {});

    return Response.json({
      ok: true,
      checked: results.length,
      outcomes,
    });
  } catch (error) {
    console.error("[cron/reconcile-ligdicash]", error);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

export async function GET(request) {
  return runReconciliation(request);
}

export async function POST(request) {
  return runReconciliation(request);
}
