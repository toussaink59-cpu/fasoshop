import sql from "@/lib/db";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { adminGuard } from "@/lib/adminAuth";

// POST : paiement manuel du livreur, uniquement après livraison confirmée.
export async function POST(request, { params }) {
  const guardError = await adminGuard(request);
  if (guardError) return guardError;

  const userId = request.headers.get("x-user-id");
  const userRole = request.headers.get("x-user-role");
  if (!userId || userRole !== "admin") {
    return Response.json({ error: "Accès refusé." }, { status: 403 });
  }

  const ip = clientKey(request);
  const ipAllowed = await rateLimit(`admin-courier:ip:${ip}`, { limit: 5, windowMs: 60_000 });
  const adminAllowed = await rateLimit(`admin-courier:user:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!ipAllowed || !adminAllowed) {
    return Response.json({ error: "Trop d'opérations. Réessayez dans une minute." }, { status: 429 });
  }

  try {
    const { id } = await params;
    const courierId = Number(id);
    if (!Number.isSafeInteger(courierId) || courierId <= 0) {
      return Response.json({ error: "Payout livreur invalide." }, { status: 400 });
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 4 * 1024) {
      return Response.json({ error: "Requête trop volumineuse." }, { status: 413 });
    }
    const body = await request.json().catch(() => null);
    const reference = String(body?.transactionReference || "")
      .trim().replace(/[^a-zA-Z0-9._:/-]/g, "").slice(0, 100);
    if (reference.length < 5) {
      return Response.json({ error: "Référence de paiement requise (5 caractères minimum)." }, { status: 400 });
    }

    const [admin] = await sql`
      SELECT id, role, status FROM users WHERE id = ${userId}
    `;
    if (!admin || admin.role !== "admin" || admin.status === "suspended") {
      return Response.json({ error: "Accès refusé." }, { status: 403 });
    }

    const payout = await sql.begin(async (tx) => {
      const [row] = await tx`
        SELECT c.id, c.order_id, c.shop_id, c.amount, c.status,
               o.status AS order_status, o.payment_status, o.dispute_open,
               l.delivery_status
        FROM courier_payouts c
        JOIN orders o ON o.id = c.order_id
        LEFT JOIN shop_commission_ledger l
          ON c.shop_id IS NOT NULL
         AND l.order_id = c.order_id
         AND l.shop_id = c.shop_id
        WHERE c.id = ${courierId}
        FOR UPDATE OF c
      `;
      if (!row) throw Object.assign(new Error("Payout livreur introuvable."), { code: "not_found" });
      if (row.status === "voided") throw Object.assign(new Error("Ce versement livreur a été annulé (commande annulée)."), { code: "already_paid" });
      if (row.status !== "due") throw Object.assign(new Error("Ce payout livreur a déjà été traité."), { code: "already_paid" });
      const delivered = row.shop_id !== null
        ? row.delivery_status === "delivered"
        : row.order_status === "delivered";
      if (!delivered || row.payment_status !== "paid" || row.order_status === "cancelled" || row.dispute_open) {
        throw Object.assign(new Error("La livraison et le paiement doivent être confirmés, sans annulation ni litige, avant le versement."), { code: "not_eligible" });
      }

      const [successPayment] = await tx`
        SELECT id FROM payments
        WHERE order_id = ${row.order_id} AND status = 'success'
        LIMIT 1
      `;
      if (!successPayment) {
        throw Object.assign(new Error("Paiement de la commande non confirmé."), { code: "not_eligible" });
      }

      await tx`
        SELECT pg_advisory_xact_lock(hashtext('courier-payout-reference'), hashtext(${reference}))
      `;
      const [used] = await tx`
        SELECT id FROM courier_payouts
        WHERE payment_reference = ${reference}
        LIMIT 1
      `;
      if (used) throw Object.assign(new Error("Cette référence a déjà été utilisée."), { code: "duplicate_reference" });

      const [updated] = await tx`
        UPDATE courier_payouts
        SET status = 'paid', paid_at = NOW(), payment_reference = ${reference}
        WHERE id = ${courierId} AND status = 'due'
        RETURNING id, order_id, shop_id, amount
      `;
      if (!updated) throw Object.assign(new Error("Ce paiement a déjà été enregistré."), { code: "already_paid" });

      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address)
        VALUES (${userId}, 'courier_paid', 'courier_payout', ${courierId}, ${ip})
      `.catch(() => {});
      return updated;
    });

    return Response.json({ ok: true, payout });
  } catch (err) {
    const status = err?.code === "not_found" ? 404
      : ["not_eligible", "already_paid", "duplicate_reference"].includes(err?.code) ? 409
      : 400;
    return Response.json({ error: err?.message || "Impossible de traiter le paiement livreur." }, { status });
  }
}
