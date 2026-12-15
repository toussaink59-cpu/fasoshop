import { isValidCronAuth } from "@/lib/cronAuth";
import {
  cancelExpiredOrders,
  dispatchPendingExpirationEmails,
} from "@/lib/queries/cancelExpiredOrders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function runExpiration(request) {
  if (!isValidCronAuth(request)) {
    if (!process.env.CRON_SECRET) {
      console.error("[cron] CRON_SECRET non defini - refus");
    }
    return Response.json({ error: "Non autorise." }, { status: 401 });
  }

  try {
    const cancellation = await cancelExpiredOrders();
    if (cancellation.error) {
      return Response.json({ error: "Erreur serveur." }, { status: 500 });
    }

    // L'envoi réseau est réservé au Cron : les routes checkout, paiement et
    // espace vendeur ne bloquent que sur l'annulation transactionnelle.
    const emailStats = await dispatchPendingExpirationEmails();

    return Response.json({
      ok: true,
      expiredCount: cancellation.cancelledCount,
      emailAttempts: emailStats.attempted,
      emailsSent: emailStats.sent,
      emailsFailed: emailStats.failed,
    });
  } catch (error) {
    console.error("[cron/expire-orders]", error);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

export async function GET(request) {
  return runExpiration(request);
}

export async function POST(request) {
  return runExpiration(request);
}
