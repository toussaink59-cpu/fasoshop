export const runtime = "nodejs";

// app/api/payments/[provider]/webhook/route.js
import sql from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { getProvider } from "@/lib/payment/provider";
import { sendMail, emailTemplates, sendNewOrderToVendor, sendLowStockAlert } from "@/lib/email";
import { logger, generateRequestId } from "@/lib/logger";
import { getSuccessfulPaymentOrderOutcome } from "@/lib/payment/financial-guards.mjs";
import {
  parseLigdicashCallbackBody,
  normalizeLigdicashStatus,
  getLigdicashConfirmedAmount,
} from "@/lib/payment/ligdicash-protocol.mjs";

export async function POST(request, { params }) {
  const requestId = generateRequestId();
  const startTime = Date.now();

  const { provider: providerName } = await params;

  try {
    const provider = getProvider();

    if (provider.name !== providerName) {
      return Response.json(
        { error: "Fournisseur inconnu." },
        { status: 404 }
      );
    }

    const { adapter } = provider;

    // =========================================================
    // 1. Lire le payload brut
    // =========================================================

    const rawBody = await request.text();
    let body;
    let event;

    if (providerName === "ligdicash") {
      // LigdiCash publie deux callbacks par événement : JSON et
      // application/x-www-form-urlencoded. Le payload reçu n'est jamais
      // une preuve de paiement ; seule la confirmation serveur est fiable.
      try {
        body = parseLigdicashCallbackBody(
          rawBody,
          request.headers.get("content-type") || ""
        );
        event = await adapter.parseWebhookEvent(body);
      } catch (parseError) {
        logger.warn("LigdiCash callback payload ignored", {
          route: "/api/payments/ligdicash/webhook",
          method: "POST",
          request_id: requestId,
          error: parseError?.message || "invalid_payload",
        });
        return Response.json({ received: true, ignored: true });
      }

      const callbackTransactionId = String(event?.transactionId || "").trim();
      if (!callbackTransactionId || callbackTransactionId.length > 200) {
        return Response.json({ received: true, ignored: true, reason: "transaction_id_missing" });
      }

      const isSponsorship = callbackTransactionId.startsWith("KMX-SPONSOR-");
      let storedPayment;

      if (isSponsorship) {
        [storedPayment] = await sql`
          SELECT
            sr.id,
            sr.price_fcfa AS amount,
            sr.status,
            sr.provider_token,
            s.vendor_id
          FROM sponsorship_requests sr
          JOIN shops s ON s.id = sr.shop_id
          WHERE sr.payment_id = ${callbackTransactionId}
          LIMIT 1
        `;
      } else {
        [storedPayment] = await sql`
          SELECT
            p.id,
            p.order_id,
            p.amount,
            p.status,
            p.provider_token,
            o.buyer_id
          FROM payments p
          JOIN orders o ON o.id = p.order_id
          WHERE p.transaction_id = ${callbackTransactionId}
            AND p.provider = 'ligdicash'
          LIMIT 1
        `;
      }

      // Les callbacks inconnus ne doivent jamais créer de transaction.
      if (!storedPayment) {
        logger.warn("LigdiCash callback references unknown transaction", {
          route: "/api/payments/ligdicash/webhook",
          method: "POST",
          request_id: requestId,
          transaction_id: callbackTransactionId,
        });
        return Response.json({ received: true, ignored: true });
      }

      const isAlreadyFinal = isSponsorship
        ? ["approved", "rejected"].includes(String(storedPayment.status))
        : ["success", "failed"].includes(String(storedPayment.status));

      if (isAlreadyFinal) {
        return Response.json({ received: true, alreadyProcessed: true });
      }

      const providerToken = String(storedPayment.provider_token || "").trim();
      if (!providerToken) {
        // Peut arriver si le callback arrive immédiatement après la création,
        // avant la sauvegarde du token. Réponse temporaire pour permettre
        // une nouvelle livraison du callback, jamais de paiement sur payload seul.
        logger.error("LigdiCash callback arrived before confirmation token was stored", {
          route: "/api/payments/ligdicash/webhook",
          method: "POST",
          request_id: requestId,
          transaction_id: callbackTransactionId,
        });
        return Response.json({ error: "Confirmation token not ready." }, { status: 503 });
      }

      let confirmation;
      try {
        confirmation = await adapter.confirmPayment({ providerToken });
      } catch (confirmationError) {
        logger.error("LigdiCash server-side confirmation failed", {
          route: "/api/payments/ligdicash/webhook",
          method: "POST",
          request_id: requestId,
          transaction_id: callbackTransactionId,
          error: confirmationError?.message || "confirmation_failed",
        });
        return Response.json({ error: "Payment confirmation temporarily unavailable." }, { status: 503 });
      }

      if (
        confirmation.transactionId &&
        String(confirmation.transactionId) !== callbackTransactionId
      ) {
        const auditUserId = isSponsorship ? storedPayment.vendor_id : storedPayment.buyer_id;
        if (auditUserId) {
          await sql`
            INSERT INTO security_audit_log
              (user_id, action, resource_type, resource_id, ip_address)
            VALUES
              (
                ${auditUserId},
                ${isSponsorship ? "ligdicash_sponsorship_transaction_mismatch" : "ligdicash_transaction_mismatch"},
                ${isSponsorship ? "sponsorship" : "payment"},
                ${storedPayment.id},
                'ligdicash'
              )
          `.catch(() => {});
        }

        logger.error("LigdiCash confirmation transaction id mismatch", {
          route: "/api/payments/ligdicash/webhook",
          method: "POST",
          request_id: requestId,
          transaction_id: callbackTransactionId,
          confirmed_transaction_id: String(confirmation.transactionId),
        });
        return Response.json({ received: true, manualReviewRequired: true });
      }

      const confirmedStatus = normalizeLigdicashStatus(confirmation.status);
      if (confirmedStatus === "pending") {
        // pending peut durer plusieurs jours. On ne clôture pas, ne libère pas
        // le stock et ne crée jamais automatiquement une deuxième facture.
        return Response.json({ received: true, status: "pending" });
      }

      if (confirmedStatus === "unknown") {
        logger.error("LigdiCash returned unsupported confirmation status", {
          route: "/api/payments/ligdicash/webhook",
          method: "POST",
          request_id: requestId,
          transaction_id: callbackTransactionId,
        });
        return Response.json({ error: "Unknown payment confirmation status." }, { status: 503 });
      }

      const confirmedAmount = getLigdicashConfirmedAmount(confirmation);
      const expectedAmount = Number(storedPayment.amount);
      if (
        confirmedAmount === null ||
        !Number.isFinite(expectedAmount) ||
        expectedAmount <= 0 ||
        Math.abs(confirmedAmount - expectedAmount) > 1
      ) {
        // Le paiement peut avoir été encaissé, mais un montant incohérent
        // ne doit jamais activer la commande ni la transformer en échec.
        // Il reste en revue manuelle avec le statut financier inchangé.
        const auditUserId = isSponsorship ? storedPayment.vendor_id : storedPayment.buyer_id;
        if (auditUserId) {
          await sql`
            INSERT INTO security_audit_log
              (user_id, action, resource_type, resource_id, ip_address)
            VALUES
              (
                ${auditUserId},
                ${isSponsorship ? "ligdicash_sponsorship_amount_mismatch" : "ligdicash_amount_mismatch"},
                ${isSponsorship ? "sponsorship" : "payment"},
                ${storedPayment.id},
                'ligdicash'
              )
          `.catch(() => {});
        }

        logger.error("LigdiCash confirmed amount mismatch — manual review required", {
          route: "/api/payments/ligdicash/webhook",
          method: "POST",
          request_id: requestId,
          transaction_id: callbackTransactionId,
          expected_amount: expectedAmount,
          confirmed_amount: confirmedAmount,
        });
        return Response.json({ received: true, manualReviewRequired: true });
      }

      if (isSponsorship && confirmedStatus === "failed") {
        await sql`
          UPDATE sponsorship_requests
          SET
            status = 'rejected',
            admin_notes = COALESCE(admin_notes || ' | ', '') || 'Paiement LigdiCash non abouti.',
            reviewed_at = NOW()
          WHERE id = ${storedPayment.id}
            AND status = 'pending'
        `;
        return Response.json({ received: true, status: "failed" });
      }

      event = {
        transactionId: callbackTransactionId,
        status: confirmedStatus,
        amount: confirmedAmount,
        raw: body,
        confirmation,
      };
    } else {
      // Les autres fournisseurs conservent leur contrat de signature HMAC.
      const signatureHeader =
        request.headers.get("x-signature") ||
        request.headers.get("x-hub-signature-256") ||
        request.headers.get("x-cinetpay-signature") ||
        "";

      const signatureValid = await adapter.verifyWebhookSignature(
        rawBody,
        signatureHeader
      );

      if (!signatureValid) {
        logger.warn("Webhook signature invalid", {
          route: "/api/payments/" + providerName + "/webhook",
          method: "POST",
          request_id: requestId,
          provider: providerName,
          duration_ms: Date.now() - startTime,
        });

        return Response.json(
          { error: "Signature invalide." },
          { status: 403 }
        );
      }

      try {
        body = JSON.parse(rawBody);
      } catch {
        return Response.json(
          { error: "Payload JSON invalide." },
          { status: 400 }
        );
      }

      event = await adapter.parseWebhookEvent(body);
    }

    if (!event?.transactionId) {
      logger.warn("Webhook missing transaction_id", {
        route: "/api/payments/" + providerName + "/webhook",
        method: "POST",
        request_id: requestId,
        provider: providerName,
        body_preview: JSON.stringify(body).slice(0, 200),
        duration_ms: Date.now() - startTime,
      });

      return Response.json(
        { error: "transaction_id manquant." },
        { status: 400 }
      );
    }

    const transactionId = String(event.transactionId).trim();
    if (!transactionId || transactionId.length > 200) {
      return Response.json(
        { error: "transaction_id invalide." },
        { status: 400 }
      );
    }

    const normalizedEventStatus = String(event.status || "").toLowerCase();
    if (!["success", "failed"].includes(normalizedEventStatus)) {
      logger.warn("Webhook ignored: unrecognized provider status", {
        route: "/api/payments/" + providerName + "/webhook",
        method: "POST",
        request_id: requestId,
        provider: providerName,
        transaction_id: transactionId,
        provider_status: String(event.status || "missing").slice(0, 80),
        duration_ms: Date.now() - startTime,
      });
      return Response.json({
        received: true,
        ignored: true,
        reason: "unrecognized_provider_status",
      });
    }

    // Un échec fournisseur ne doit jamais activer un sponsoring.
    // LigdiCash a déjà été confirmé par l'API serveur avant d'arriver ici.
    if (transactionId.startsWith("KMX-SPONSOR-") && normalizedEventStatus !== "success") {
      return Response.json({
        received: true,
        status: "failed",
        ignored: true,
      });
    }

    // =========================================================
    // 5. Validation stricte du montant
    //
    // IMPORTANT :
    // - montant obligatoire
    // - montant numérique
    // - montant fini
    // - plafond de sécurité
    // - tolérance métier de 1 FCFA ensuite
    // =========================================================

    const eventAmount = Number(event.amount);

    const amountValid =
      event.amount !== undefined &&
      event.amount !== null &&
      Number.isFinite(eventAmount) &&
      eventAmount > 0 &&
      Math.abs(eventAmount) <= 100_000_000;

    // =========================================================
    // 6. BRANCHE SPONSORING
    // =========================================================

    if (transactionId.startsWith("KMX-SPONSOR-")) {
      if (normalizedEventStatus !== "success") {
        return Response.json({ received: true, ignored: true, status: "failed" });
      }
      const match = transactionId.match(
        /^KMX-SPONSOR-(\d+)-/
      );

      const sponsorId = match ? Number(match[1]) : null;

      if (
        !Number.isInteger(sponsorId) ||
        sponsorId <= 0
      ) {
        console.warn(
          `[webhook] ID sponsoring illisible: ${transactionId}`
        );

        return Response.json({
          received: true,
        });
      }

      const sponsorResult = await sql.begin(
        async (tx) => {
          // ---------------------------------------------------
          // IMPORTANT :
          // SELECT + FOR UPDATE DANS LA MÊME TRANSACTION
          // ---------------------------------------------------

          const [sr] = await tx`
            SELECT
              id,
              product_id,
              duration_days,
              price_fcfa,
              status
            FROM sponsorship_requests
            WHERE id = ${sponsorId}
            FOR UPDATE
          `;

          if (!sr) {
            return {
              type: "not_found",
            };
          }

          // Déjà traité
          if (
            sr.status === "approved" ||
            sr.status === "rejected"
          ) {
            return {
              type: "already_processed",
            };
          }

          // ---------------------------------------------------
          // Montant obligatoire
          // ---------------------------------------------------

          if (!amountValid) {
            console.error(
              `[webhook] Montant sponsoring absent/illisible`,
              {
                sponsorId,
                raw: event.amount,
              }
            );

            await tx`
              UPDATE sponsorship_requests
              SET
                status = 'rejected',
                admin_notes = 'Montant webhook illisible',
                reviewed_at = NOW()
              WHERE id = ${sr.id}
                AND status = 'pending'
            `;

            return {
              type: "invalid_amount",
            };
          }

          // ---------------------------------------------------
          // Vérification stricte du montant
          // ---------------------------------------------------

          const expectedAmount =
            Number(sr.price_fcfa);

          if (
            !Number.isFinite(expectedAmount) ||
            Math.abs(
              eventAmount - expectedAmount
            ) > 1
          ) {
            console.error(
              `[webhook] Montant sponsoring incohérent`,
              {
                expected: expectedAmount,
                received: eventAmount,
                sponsorId,
              }
            );

            await tx`
              UPDATE sponsorship_requests
              SET
                status = 'rejected',
                admin_notes = 'Montant incohérent',
                reviewed_at = NOW()
              WHERE id = ${sr.id}
                AND status = 'pending'
            `;

            return {
              type: "amount_mismatch",
            };
          }

          // ---------------------------------------------------
          // Validation du statut attendu
          //
          // Si ta logique métier autorise seulement pending,
          // on verrouille également ce cas.
          // ---------------------------------------------------

          if (sr.status !== "pending") {
            return {
              type: "invalid_status",
            };
          }

          // ---------------------------------------------------
          // Durée sûre
          // ---------------------------------------------------

          const durationDays = Number(
            sr.duration_days || 30
          );

          if (
            !Number.isInteger(durationDays) ||
            durationDays <= 0 ||
            durationDays > 3650
          ) {
            console.error(
              `[webhook] Durée sponsoring invalide`,
              {
                sponsorId: sr.id,
                duration_days: sr.duration_days,
              }
            );

            await tx`
              UPDATE sponsorship_requests
              SET
                status = 'rejected',
                admin_notes = 'Durée sponsoring invalide',
                reviewed_at = NOW()
              WHERE id = ${sr.id}
                AND status = 'pending'
            `;

            return {
              type: "invalid_duration",
            };
          }

          // ---------------------------------------------------
          // Activation atomique
          // ---------------------------------------------------

          const [updatedSponsor] = await tx`
            UPDATE sponsorship_requests
            SET
              status = 'approved',
              reviewed_at = NOW()
            WHERE id = ${sr.id}
              AND status = 'pending'
            RETURNING id
          `;

          // Si aucun row n'a été modifié, un traitement
          // concurrent a déjà changé le statut.
          if (!updatedSponsor) {
            return {
              type: "already_processed",
            };
          }

          await tx`
            UPDATE products
            SET
              is_sponsored = true,
              sponsored_until =
                NOW() +
                (${durationDays} * INTERVAL '1 day')
            WHERE id = ${sr.product_id}
          `;

          return {
            type: "success",
            sponsorId: sr.id,
          };
        }
      );

      // -------------------------------------------------------
      // Réponses sponsoring APRÈS COMMIT
      // -------------------------------------------------------

      if (sponsorResult.type === "not_found") {
        console.warn(
          `[webhook] Sponsoring #${sponsorId} introuvable`
        );

        return Response.json({
          received: true,
        });
      }

      if (
        sponsorResult.type === "already_processed"
      ) {
        return Response.json({
          received: true,
          alreadyProcessed: true,
        });
      }

      if (
        sponsorResult.type === "invalid_amount"
      ) {
        return Response.json(
          { error: "Montant illisible." },
          { status: 400 }
        );
      }

      if (
        sponsorResult.type === "amount_mismatch"
      ) {
        return Response.json(
          { error: "Montant incohérent." },
          { status: 400 }
        );
      }

      if (
        sponsorResult.type === "invalid_status"
      ) {
        return Response.json(
          { error: "Statut sponsoring invalide." },
          { status: 400 }
        );
      }

      if (
        sponsorResult.type === "invalid_duration"
      ) {
        return Response.json(
          { error: "Durée sponsoring invalide." },
          { status: 400 }
        );
      }

      logger.info("Sponsorship webhook processed", {
        route:
          "/api/payments/" +
          providerName +
          "/webhook",
        method: "POST",
        request_id: requestId,
        provider: providerName,
        transaction_id: transactionId,
        sponsor_id: sponsorResult.sponsorId,
        status: "approved",
        duration_ms:
          Date.now() - startTime,
      });

      return Response.json({
        received: true,
        status: "approved",
      });
    }

    // =========================================================
    // 7. BRANCHE COMMANDES
    // =========================================================

    const paymentResult = await sql.begin(
      async (tx) => {
        // ---------------------------------------------------
        // CRITIQUE :
        // SELECT + FOR UPDATE + UPDATE = MÊME TRANSACTION
        // ---------------------------------------------------

        // Lire d'abord l'order_id sans verrou, puis verrouiller la commande
        // avant le paiement. Toutes les routes financières utilisent cet ordre
        // (commande -> paiement) pour éviter les interblocages.
        const [paymentReference] = await tx`
          SELECT order_id
          FROM payments
          WHERE transaction_id = ${transactionId}
        `;

        if (!paymentReference) {
          return { type: "not_found" };
        }

        const [order] = await tx`
          SELECT id, buyer_id, status, payment_status
          FROM orders
          WHERE id = ${paymentReference.order_id}
          FOR UPDATE
        `;

        if (!order) {
          return { type: "not_found" };
        }

        const [payment] = await tx`
          SELECT
            id,
            order_id,
            status,
            amount,
            provider
          FROM payments
          WHERE transaction_id = ${transactionId}
          FOR UPDATE
        `;

        if (!payment) {
          return { type: "not_found" };
        }

        // ---------------------------------------------------
        // Idempotence
        // ---------------------------------------------------

        if (
          payment.status === "success" ||
          payment.status === "failed"
        ) {
          return {
            type: "already_processed",
          };
        }

        // ---------------------------------------------------
        // Vérification provider
        // ---------------------------------------------------

        if (
          payment.provider &&
          payment.provider !== providerName
        ) {
          console.error(
            `[webhook] Fournisseur incohérent pour ${transactionId}`,
            {
              expected: payment.provider,
              got: providerName,
            }
          );

          return {
            type: "provider_mismatch",
          };
        }

        // Un callback signé annonçant un succès avec un montant inutilisable
        // doit rester bloqué en "initiated". Le fournisseur a pu débiter le
        // client : autoriser une nouvelle tentative exposerait à un double débit.
        const requireAmountReview = async (reason) => {
          await tx`
            UPDATE payments
            SET
              raw_response = ${JSON.stringify({
                ...body,
                kimoxa_manual_review_required: true,
                review_reason: reason,
              })}::jsonb,
              updated_at = NOW()
            WHERE id = ${payment.id}
              AND status = 'initiated'
          `;

          await tx`
            INSERT INTO security_audit_log
              (user_id, action, resource_type, resource_id, ip_address)
            VALUES
              (${order.buyer_id}, 'payment_amount_manual_review', 'payment', ${payment.id}, ${providerName})
          `.catch(() => {});

          return {
            type: "success_amount_review",
            paymentId: payment.id,
            orderId: payment.order_id,
            reason,
          };
        };

        // ---------------------------------------------------
        // Montant obligatoire
        // ---------------------------------------------------

        if (!amountValid) {
          if (normalizedEventStatus === "success") {
            return requireAmountReview("amount_missing_or_unreadable");
          }

          await tx`
            UPDATE payments
            SET
              status = 'failed',
              raw_response = ${JSON.stringify({
                ...body,
                error: "amount_missing_or_unreadable",
              })}::jsonb,
              updated_at = NOW()
            WHERE id = ${payment.id}
              AND status = 'initiated'
          `;

          return { type: "invalid_amount" };
        }

        // ---------------------------------------------------
        // Vérification montant serveur
        // ---------------------------------------------------

        const expectedPaymentAmount =
          Number(payment.amount);

        if (!Number.isFinite(expectedPaymentAmount)) {
          if (normalizedEventStatus === "success") {
            return requireAmountReview("invalid_database_amount");
          }

          await tx`
            UPDATE payments
            SET
              status = 'failed',
              raw_response = ${JSON.stringify({
                ...body,
                error: "invalid_database_amount",
              })}::jsonb,
              updated_at = NOW()
            WHERE id = ${payment.id}
              AND status = 'initiated'
          `;

          return { type: "invalid_database_amount" };
        }

        if (Math.abs(eventAmount - expectedPaymentAmount) > 1) {
          if (normalizedEventStatus === "success") {
            return requireAmountReview("amount_mismatch");
          }

          await tx`
            UPDATE payments
            SET
              status = 'failed',
              raw_response = ${JSON.stringify({
                ...body,
                error: "amount_mismatch",
              })}::jsonb,
              updated_at = NOW()
            WHERE id = ${payment.id}
              AND status = 'initiated'
          `;

          return { type: "amount_mismatch" };
        }

        // ---------------------------------------------------
        // Statut webhook valide
        // ---------------------------------------------------

        if (
          !["success", "failed"].includes(
            String(event.status)
          )
        ) {
          console.warn(
            `[webhook/${providerName}] Statut non reconnu: ${event.status}`
          );

          return {
            type: "invalid_status",
          };
        }

        const newStatus =
          event.status === "success"
            ? "success"
            : "failed";

        // ---------------------------------------------------
        // Mise à jour atomique du paiement
        // ---------------------------------------------------

        const [updatedPayment] = await tx`
          UPDATE payments
          SET
            status = ${newStatus},
            raw_response =
              ${JSON.stringify(body)}::jsonb,
            updated_at = NOW()
          WHERE id = ${payment.id}
            AND status = 'initiated'
          RETURNING id, order_id, amount
        `;

        // Sécurité supplémentaire :
        // si une autre transaction a déjà traité le paiement,
        // aucun UPDATE ne sera effectué.
        if (!updatedPayment) {
          return {
            type: "already_processed",
          };
        }

        // ---------------------------------------------------
        // SUCCÈS : commande -> paid
        // ---------------------------------------------------

        if (newStatus === "success") {
          const orderOutcome = getSuccessfulPaymentOrderOutcome(order.status);

          // Le statut financier reflète le paiement réellement reçu.
          // Une commande annulée (ou déjà engagée dans un autre état) reste
          // dans son état opérationnel et n'est jamais réactivée ici.
          await tx`
            UPDATE orders
            SET
              payment_status = 'paid',
              status = CASE WHEN status = 'pending' THEN 'paid' ELSE status END,
              sequestre_at = CASE
                WHEN status = 'pending' THEN COALESCE(sequestre_at, NOW())
                ELSE sequestre_at
              END
            WHERE id = ${payment.order_id}
          `;

          const manualReview = orderOutcome !== "apply_payment";
          const auditAction = orderOutcome === "manual_review_cancelled"
            ? "payment_success_after_cancellation"
            : manualReview
              ? "payment_success_order_state_mismatch"
              : "payment_success";

          await tx`
            INSERT INTO security_audit_log
              (
                user_id,
                action,
                resource_type,
                resource_id,
                ip_address
              )
            VALUES
              (
                ${order.buyer_id},
                ${auditAction},
                'payment',
                ${payment.id},
                ${providerName}
              )
          `;

          if (manualReview) {
            return {
              type: "success_manual_review",
              paymentId: payment.id,
              orderId: payment.order_id,
              reason: orderOutcome,
            };
          }

          return {
            type: "success",
            paymentId: payment.id,
            orderId: payment.order_id,
          };
        }

        // ---------------------------------------------------
        // ÉCHEC
        // ---------------------------------------------------

        await tx`
          INSERT INTO security_audit_log
            (
              user_id,
              action,
              resource_type,
              resource_id,
              ip_address
            )
          VALUES
            (
              ${order.buyer_id},
              'payment_failed',
              'payment',
              ${payment.id},
              ${providerName}
            )
        `;

        return {
          type: "failed",
          paymentId: payment.id,
          orderId: payment.order_id,
        };
      }
    );

    // =========================================================
    // 8. Réponses transactionnelles
    // =========================================================

    if (paymentResult.type === "not_found") {
      console.warn(
        `[webhook/${providerName}] transaction_id inconnu: ${transactionId}`
      );

      return Response.json({
        received: true,
      });
    }

    if (
      paymentResult.type ===
      "already_processed"
    ) {
      return Response.json({
        received: true,
        alreadyProcessed: true,
      });
    }

    if (
      paymentResult.type ===
      "provider_mismatch"
    ) {
      return Response.json(
        {
          error:
            "Fournisseur incohérent.",
        },
        { status: 400 }
      );
    }

    if (
      paymentResult.type ===
      "invalid_amount"
    ) {
      return Response.json(
        {
          error:
            "Montant illisible.",
        },
        { status: 400 }
      );
    }

    if (
      paymentResult.type ===
      "invalid_database_amount"
    ) {
      return Response.json(
        {
          error:
            "Montant de paiement invalide.",
        },
        { status: 400 }
      );
    }

    if (
      paymentResult.type ===
      "amount_mismatch"
    ) {
      return Response.json(
        {
          error:
            "Montant incohérent.",
        },
        { status: 400 }
      );
    }

    if (
      paymentResult.type ===
      "invalid_status"
    ) {
      return Response.json(
        {
          error:
            "Statut non reconnu.",
        },
        { status: 400 }
      );
    }

    if (paymentResult.type === "success_amount_review") {
      logger.error("Successful payment callback requires manual amount review", {
        route: "/api/payments/" + providerName + "/webhook",
        method: "POST",
        request_id: requestId,
        provider: providerName,
        transaction_id: transactionId,
        order_id: paymentResult.orderId,
        reason: paymentResult.reason,
        duration_ms: Date.now() - startTime,
      });

      // ACK fournisseur : la tentative reste bloquée et aucun second paiement,
      // activation vendeur, e-mail ou reversement ne sont déclenchés.
      return Response.json({
        received: true,
        status: "success",
        manualReviewRequired: true,
      });
    }

    if (paymentResult.type === "success_manual_review") {
      logger.warn("Successful payment requires manual order review", {
        route: "/api/payments/" + providerName + "/webhook",
        method: "POST",
        request_id: requestId,
        provider: providerName,
        transaction_id: transactionId,
        order_id: paymentResult.orderId,
        reason: paymentResult.reason,
        duration_ms: Date.now() - startTime,
      });

      // Le fournisseur reçoit un ACK afin d'éviter des retries sans fin.
      // Aucun email de livraison, réactivation ou reversement n'est déclenché.
      return Response.json({
        received: true,
        status: "success",
        manualReviewRequired: true,
      });
    }

    // =========================================================
    // 9. Email UNIQUEMENT APRÈS COMMIT
    // =========================================================

    if (
      paymentResult.type === "success"
    ) {
      try {
        const [orderInfo] =
          await sql`
            SELECT
              o.id,
              o.total,
              u.email
            FROM orders o
            JOIN users u
              ON u.id = o.buyer_id
            WHERE o.id =
              ${paymentResult.orderId}
          `;

        if (orderInfo?.email) {
          const tpl =
            emailTemplates.paymentSuccess({
              orderId: orderInfo.id,
              amount:
                Number(
                  orderInfo.total
                ).toLocaleString(
                  "fr-FR"
                ),
            });

          await sendMail({
            to: orderInfo.email,
            subject: tpl.subject,
            html: tpl.html,
          });
        }
      } catch (emailErr) {
        console.error(
          "[webhook] Email non envoyé:",
          emailErr.message
        );
      }

      // La commande ne devient visible et prépar-able par les vendeurs
      // qu'après confirmation du paiement par le fournisseur.
      try {
        const paidOrderRows = await sql`
          SELECT
            oi.quantity,
            oi.price_at_purchase,
            p.id AS product_id,
            p.name AS product_name,
            p.stock_quantity,
            p.low_stock_threshold,
            s.id AS shop_id,
            s.vendor_id,
            s.name AS shop_name,
            u.email AS vendor_email,
            u.full_name AS vendor_name,
            o.delivery_method,
            o.shipping_address
          FROM order_items oi
          JOIN products p ON p.id = oi.product_id
          JOIN shops s ON s.id = p.shop_id
          JOIN users u ON u.id = s.vendor_id
          JOIN orders o ON o.id = oi.order_id
          WHERE oi.order_id = ${paymentResult.orderId}
          ORDER BY s.id, oi.id
        `;

        const shops = new Map();
        const lowStockProducts = new Map();
        for (const row of paidOrderRows) {
          const shopId = Number(row.shop_id);
          if (!shops.has(shopId)) {
            shops.set(shopId, {
              shopId,
              vendorId: row.vendor_id,
              vendorEmail: row.vendor_email,
              vendorName: row.vendor_name,
              shopName: row.shop_name,
              deliveryMethod: row.delivery_method,
              shippingAddress: row.shipping_address,
              items: [],
              subtotal: 0,
            });
          }

          const shop = shops.get(shopId);
          const quantity = Number(row.quantity);
          const price = Number(row.price_at_purchase);
          const lineTotal = price * quantity;
          shop.items.push({
            name: row.product_name,
            quantity,
            price,
            lineTotal,
          });
          shop.subtotal += lineTotal;

          const productId = Number(row.product_id);
          if (!lowStockProducts.has(productId)) {
            lowStockProducts.set(productId, {
              product: {
                name: row.product_name,
                low_stock_threshold: row.low_stock_threshold,
              },
              vendor: {
                email: row.vendor_email,
                name: row.vendor_name,
                shopName: row.shop_name,
              },
              currentStock: Number(row.stock_quantity),
              orderedQuantity: 0,
            });
          }
          lowStockProducts.get(productId).orderedQuantity += quantity;
        }

        for (const shop of shops.values()) {
          await createNotification({
            userId: shop.vendorId,
            type: "order_new",
            title: `Nouvelle commande #${paymentResult.orderId}`,
            body: `${Math.round(shop.subtotal).toLocaleString("fr-FR")} FCFA à préparer (${shop.shopName}) — paiement confirmé`,
            link: "/vendor/orders",
            data: {
              orderId: Number(paymentResult.orderId),
              shopId: shop.shopId,
              paymentConfirmed: true,
            },
          }).catch((notificationError) => {
            console.error("[webhook] Notification vendeur non envoyée:", notificationError?.message || notificationError);
          });

          await sendNewOrderToVendor({
            vendorEmail: shop.vendorEmail,
            vendorName: shop.vendorName,
            shopName: shop.shopName,
            orderId: Number(paymentResult.orderId),
            items: shop.items,
            subtotal: shop.subtotal,
            deliveryMethod: shop.deliveryMethod,
            deliveryAddress: shop.deliveryMethod === "delivery" ? shop.shippingAddress : null,
          }).catch((vendorEmailError) => {
            console.error("[webhook] Email vendeur non envoyé:", vendorEmailError?.message || vendorEmailError);
          });
        }

        for (const stockEntry of lowStockProducts.values()) {
          const newStock = stockEntry.currentStock;
          const oldStock = newStock + stockEntry.orderedQuantity;
          const threshold = Number(stockEntry.product.low_stock_threshold);
          if (Number.isFinite(threshold) && newStock <= threshold && oldStock > threshold) {
            await sendLowStockAlert({
              product: stockEntry.product,
              vendor: stockEntry.vendor,
              oldStock,
              newStock,
            }).catch((stockAlertError) => {
              console.error("[webhook] Alerte stock bas non envoyée:", stockAlertError?.message || stockAlertError);
            });
          }
        }
      } catch (vendorDispatchError) {
        // Le paiement est déjà confirmé : une erreur de notification ne doit
        // jamais faire échouer l'ACK du webhook. L'ordre reste récupérable
        // depuis l'espace vendeur, qui filtre directement les paiements réussis.
        console.error("[webhook] Dispatch vendeur post-paiement échoué:", vendorDispatchError?.message || vendorDispatchError);
      }

      logger.info(
        "Webhook processed",
        {
          route:
            "/api/payments/" +
            providerName +
            "/webhook",
          method: "POST",
          request_id:
            requestId,
          provider:
            providerName,
          transaction_id:
            transactionId,
          status: "success",
          duration_ms:
            Date.now() -
            startTime,
        }
      );

      return Response.json({
        received: true,
        status: "success",
      });
    }

    if (
      paymentResult.type === "failed"
    ) {
      logger.info(
        "Webhook processed",
        {
          route:
            "/api/payments/" +
            providerName +
            "/webhook",
          method: "POST",
          request_id:
            requestId,
          provider:
            providerName,
          transaction_id:
            transactionId,
          status: "failed",
          duration_ms:
            Date.now() -
            startTime,
        }
      );

      return Response.json({
        received: true,
        status: "failed",
      });
    }

    // Fallback de sécurité
    return Response.json(
      {
        error:
          "État de traitement inattendu.",
      },
      { status: 500 }
    );
  } catch (err) {
    logger.error(
      "Webhook processing failed",
      {
        route:
          "/api/payments/" +
          providerName +
          "/webhook",
        method: "POST",
        request_id:
          requestId,
        provider:
          providerName,
        error:
          err?.message ||
          "Unknown error",
        duration_ms:
          Date.now() -
          startTime,
      }
    );

    return Response.json(
      {
        error:
          "Internal error",
      },
      { status: 500 }
    );
  }
}