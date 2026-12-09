import test from "node:test";
import assert from "node:assert/strict";

test("le module Sandbox se charge sans secret et refuse les opérations jusqu'à sa configuration", async () => {
  const previousSecret = process.env.PAYMENT_SANDBOX_SECRET;
  delete process.env.PAYMENT_SANDBOX_SECRET;

  try {
    const {
      createSandboxCapability,
      verifySandboxCapability,
    } = await import("../lib/sandboxAuth.js");

    assert.throws(
      () => createSandboxCapability({
        transactionId: "KMX-TEST-1",
        amount: 1500,
      }),
      /PAYMENT_SANDBOX_SECRET non configuré/
    );

    assert.equal(
      verifySandboxCapability({
        token: "capability.invalide",
        transactionId: "KMX-TEST-1",
        amount: 1500,
      }),
      false
    );

    process.env.PAYMENT_SANDBOX_SECRET = "unit-test-only-sandbox-secret";

    const token = createSandboxCapability({
      transactionId: "KMX-TEST-1",
      amount: 1500,
    });

    assert.equal(
      verifySandboxCapability({
        token,
        transactionId: "KMX-TEST-1",
        amount: 1500,
      }),
      true
    );

    assert.equal(
      verifySandboxCapability({
        token,
        transactionId: "KMX-TEST-1",
        amount: 1501,
      }),
      false
    );

    delete process.env.PAYMENT_SANDBOX_SECRET;

    assert.equal(
      verifySandboxCapability({
        token,
        transactionId: "KMX-TEST-1",
        amount: 1500,
      }),
      false
    );
  } finally {
    if (previousSecret === undefined) {
      delete process.env.PAYMENT_SANDBOX_SECRET;
    } else {
      process.env.PAYMENT_SANDBOX_SECRET = previousSecret;
    }
  }
});
