import sql from "@/lib/db";
import { sendMail, emailTemplates } from "@/lib/email";
import { isOrderPaymentExpirationDue } from "@/lib/payment/order-expiration.mjs";

const CANCELLATION_BATCH_SIZE = 50;
const EMAIL_BATCH_SIZE = 20;

async function cancelExpiredBatch() {
  return sql.begin(async (tx) => {
    const orders = await tx`
      SELECT
        o.id,
        o.buyer_id,
        o.status,
        o.payment_status,
        o.payment_method,
        o.created_at,
        o.expires_at,
        o.total,
        u.email AS buyer_email,
        u.full_name AS buyer_name
      FROM orders o
      JOIN users u ON u.id = o.buyer_id
      WHERE o.status = 'pending'
        AND o.payment_method = 'mobile_money'
        AND o.payment_status <> 'paid'
        AND (
          (o.expires_at IS NOT NULL AND o.expires_at <= NOW())
          OR (o.expires_at IS NULL AND o.created_at <= NOW() - INTERVAL '24 hours')
        )
        -- Ne pas laisser les tentatives actives ou ambiguës monopoliser le lot :
        -- elles restent en attente de réconciliation et ne sont pas annulables.
        AND NOT EXISTS (
          SELECT 1
          FROM payments p
          WHERE p.order_id = o.id
            AND p.status IN ('initiated', 'success')
        )
        AND NOT EXISTS (
          SELECT 1
          FROM shop_commission_ledger scl
          WHERE scl.order_id = o.id
            AND scl.payout_status = 'paid'
        )
      ORDER BY COALESCE(o.expires_at, o.created_at + INTERVAL '24 hours'), o.id
      LIMIT ${CANCELLATION_BATCH_SIZE}
      FOR UPDATE OF o SKIP LOCKED
    `;

    let cancelledCount = 0;

    for (const order of orders) {
      const payments = await tx`
        SELECT status
        FROM payments
        WHERE order_id = ${order.id}
        FOR UPDATE
      `;
      const [paidLedger] = await tx`
        SELECT id
        FROM shop_commission_ledger
        WHERE order_id = ${order.id}
          AND payout_status = 'paid'
        LIMIT 1
      `;

      const mayExpire = isOrderPaymentExpirationDue({
        status: order.status,
        paymentMethod: order.payment_method,
        paymentStatus: order.payment_status,
        createdAt: order.created_at,
        expiresAt: order.expires_at,
        paymentStatuses: payments.map((payment) => payment.status),
        hasPaidLedger: Boolean(paidLedger),
      });
      if (!mayExpire) continue;

      const [cancelled] = await tx`
        UPDATE orders
        SET status = 'cancelled'
        WHERE id = ${order.id}
          AND status = 'pending'
          AND payment_method = 'mobile_money'
          AND payment_status <> 'paid'
        RETURNING id
      `;
      if (!cancelled) continue;

      const items = await tx`
        SELECT product_id, quantity
        FROM order_items
        WHERE order_id = ${order.id}
      `;

      for (const item of items) {
        await tx`
          UPDATE products
          SET stock_quantity = stock_quantity + ${item.quantity},
              updated_at = NOW()
          WHERE id = ${item.product_id}
        `;
        await tx`
          INSERT INTO stock_movements (product_id, type, quantity, reason)
          VALUES (
            ${item.product_id},
            'adjustment',
            ${item.quantity},
            ${"Restauration stock — paiement expiré, commande #" + order.id}
          )
        `;
      }

      await tx`
        UPDATE shop_commission_ledger
        SET status = 'voided',
            commission_amount = 0,
            payout_amount = 0,
            delivery_status = 'cancelled'
        WHERE order_id = ${order.id}
          AND payout_status <> 'paid'
      `;

      await tx`
        UPDATE courier_payouts
        SET status = 'voided', voided_at = NOW(), void_reason = 'payment_window_expired'
        WHERE order_id = ${order.id}
          AND status = 'due'
      `;

      await tx`
        INSERT INTO order_status_history
          (order_id, from_status, to_status, actor_id, actor_role, reason)
        VALUES (
          ${order.id},
          'pending',
          'cancelled',
          0,
          'system',
          'auto_expire_unpaid_payment_window'
        )
      `;

      await tx`
        INSERT INTO security_audit_log
          (user_id, action, resource_type, resource_id, ip_address)
        VALUES
          (${order.buyer_id}, 'order_payment_expired', 'order', ${order.id}, 'system')
      `;

      if (typeof order.buyer_email === "string" && order.buyer_email.includes("@")) {
        await tx`
          INSERT INTO order_payment_expiration_emails
            (order_id, recipient_email, recipient_name, order_total)
          VALUES (
            ${order.id},
            ${order.buyer_email},
            ${order.buyer_name || ""},
            ${Number(order.total) || 0}
          )
          ON CONFLICT (order_id) DO NOTHING
        `;
      }

      cancelledCount += 1;
    }

    return cancelledCount;
  });
}

export async function dispatchPendingExpirationEmails() {
  const claimed = await sql.begin(async (tx) => {
    const rows = await tx`
      SELECT
        id,
        order_id,
        recipient_email,
        recipient_name,
        order_total
      FROM order_payment_expiration_emails
      WHERE sent_at IS NULL
        AND next_attempt_at <= NOW()
        AND (locked_until IS NULL OR locked_until <= NOW())
      ORDER BY created_at, id
      LIMIT ${EMAIL_BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    `;

    for (const row of rows) {
      await tx`
        UPDATE order_payment_expiration_emails
        SET locked_until = NOW() + INTERVAL '5 minutes',
            attempt_count = attempt_count + 1
        WHERE id = ${row.id}
          AND sent_at IS NULL
      `;
    }

    return rows;
  });

  let sent = 0;
  let failed = 0;

  for (const row of claimed) {
    try {
      const template = emailTemplates.orderPaymentExpired({
        orderId: row.order_id,
        total: row.order_total,
        buyerName: row.recipient_name,
      });
      const result = await sendMail({
        to: row.recipient_email,
        subject: template.subject,
        text: template.text,
        html: template.html,
        idempotencyKey: `order-payment-expired-${row.order_id}`,
      });

      if (result.sent) {
        await sql`
          UPDATE order_payment_expiration_emails
          SET sent_at = NOW(),
              locked_until = NULL,
              last_error = NULL,
              resend_message_id = ${result.id || null}
          WHERE id = ${row.id}
            AND sent_at IS NULL
        `;
        sent += 1;
      } else {
        const errorMessage = String(result.error || result.reason || "email_send_failed").slice(0, 500);
        await sql`
          UPDATE order_payment_expiration_emails
          SET locked_until = NULL,
              next_attempt_at = NOW() + INTERVAL '15 minutes',
              last_error = ${errorMessage}
          WHERE id = ${row.id}
            AND sent_at IS NULL
        `;
        failed += 1;
      }
    } catch (error) {
      const errorMessage = String(error?.message || "email_send_failed").slice(0, 500);
      await sql`
        UPDATE order_payment_expiration_emails
        SET locked_until = NULL,
            next_attempt_at = NOW() + INTERVAL '15 minutes',
            last_error = ${errorMessage}
        WHERE id = ${row.id}
          AND sent_at IS NULL
      `.catch(() => {});
      failed += 1;
    }
  }

  return { attempted: claimed.length, sent, failed };
}

export async function cancelExpiredOrders() {
  try {
    const cancelledCount = await cancelExpiredBatch();
    return { cancelledCount };
  } catch (error) {
    console.error("[cancelExpiredOrders]", error);
    return { cancelledCount: 0, error: true };
  }
}
