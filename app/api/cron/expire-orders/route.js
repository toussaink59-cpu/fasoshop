import { isValidCronAuth } from "@/lib/cronAuth";
import { cancelExpiredOrders } from "@/lib/queries/cancelExpiredOrders";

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

  const result = await cancelExpiredOrders();
  if (result.error) {
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }

  return Response.json({
    ok: true,
    expiredCount: result.cancelledCount,
    emailAttempts: result.emailAttempted,
    emailsSent: result.emailSent,
    emailsFailed: result.emailFailed,
  });
}

export async function GET(request) {
  return runExpiration(request);
}

export async function POST(request) {
  return runExpiration(request);
}
