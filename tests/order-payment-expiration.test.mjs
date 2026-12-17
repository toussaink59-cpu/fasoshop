import test from "node:test";
import assert from "node:assert/strict";
import {
  ORDER_PAYMENT_WINDOW_HOURS,
  ORDER_PAYMENT_WINDOW_MS,
  isOrderPaymentExpirationDue,
} from "../lib/payment/order-expiration.mjs";

const now = new Date("2026-12-15T12:00:00.000Z");
const createdAt = new Date(now.getTime() - ORDER_PAYMENT_WINDOW_MS - 1).toISOString();

test("la fenêtre de paiement standard est de 24 heures", () => {
  assert.equal(ORDER_PAYMENT_WINDOW_HOURS, 24);
  assert.equal(ORDER_PAYMENT_WINDOW_MS, 24 * 60 * 60 * 1000);
});

test("une commande pending sans paiement devient expirée après son échéance", () => {
  assert.equal(isOrderPaymentExpirationDue({
    paymentMethod: "mobile_money",
    status: "pending",
    paymentStatus: "pending",
    createdAt,
    expiresAt: new Date(now.getTime() - 1).toISOString(),
    now,
  }), true);
});

test("une commande n'expire pas avant son échéance", () => {
  assert.equal(isOrderPaymentExpirationDue({
    paymentMethod: "mobile_money",
    status: "pending",
    paymentStatus: "pending",
    createdAt,
    expiresAt: new Date(now.getTime() + 1).toISOString(),
    now,
  }), false);
});

test("une commande payée ou déjà traitée n'expire jamais", () => {
  for (const input of [
    { status: "pending", paymentStatus: "paid" },
    { status: "paid", paymentStatus: "pending" },
    { status: "shipped", paymentStatus: "pending" },
    { status: "cancelled", paymentStatus: "pending" },
  ]) {
    assert.equal(isOrderPaymentExpirationDue({
      paymentMethod: "mobile_money",
      ...input,
      createdAt,
      expiresAt: new Date(now.getTime() - 1).toISOString(),
      now,
    }), false);
  }
});

test("une tentative de paiement initiée ou réussie bloque l'expiration", () => {
  for (const paymentStatus of ["initiated", "success"]) {
    assert.equal(isOrderPaymentExpirationDue({
      paymentMethod: "mobile_money",
      status: "pending",
      paymentStatus: "pending",
      createdAt,
      expiresAt: new Date(now.getTime() - 1).toISOString(),
      paymentStatuses: [paymentStatus],
      now,
    }), false);
  }
});

test("un ledger déjà payé bloque l'expiration", () => {
  assert.equal(isOrderPaymentExpirationDue({
    paymentMethod: "mobile_money",
    status: "pending",
    paymentStatus: "pending",
    createdAt,
    expiresAt: new Date(now.getTime() - 1).toISOString(),
    hasPaidLedger: true,
    now,
  }), false);
});

test("les anciennes commandes sans expires_at utilisent created_at + 24 h", () => {
  const justBeforeDeadline = new Date(now.getTime() - ORDER_PAYMENT_WINDOW_MS + 1).toISOString();
  const justAfterDeadline = new Date(now.getTime() - ORDER_PAYMENT_WINDOW_MS - 1).toISOString();

  assert.equal(isOrderPaymentExpirationDue({
    paymentMethod: "mobile_money",
    status: "pending",
    paymentStatus: "pending",
    createdAt: justBeforeDeadline,
    now,
  }), false);

  assert.equal(isOrderPaymentExpirationDue({
    paymentMethod: "mobile_money",
    status: "pending",
    paymentStatus: "pending",
    createdAt: justAfterDeadline,
    now,
  }), true);
});


test("les anciennes commandes COD restent hors de l'expiration Mobile Money", () => {
  assert.equal(isOrderPaymentExpirationDue({
    paymentMethod: "cod",
    status: "pending",
    paymentStatus: "pending",
    createdAt,
    expiresAt: new Date(now.getTime() - 1).toISOString(),
    now,
  }), false);
});
