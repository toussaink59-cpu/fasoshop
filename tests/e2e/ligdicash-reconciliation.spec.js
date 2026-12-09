import { test, expect } from "@playwright/test";

test("la réconciliation LigdiCash refuse les appels sans secret Cron", async ({ request }) => {
  const response = await request.get("/api/cron/reconcile-ligdicash");
  expect(response.status()).toBe(401);
});

test("la réconciliation ne lance rien tant que LigdiCash n'est pas le fournisseur actif", async ({ request }) => {
  const response = await request.get("/api/cron/reconcile-ligdicash", {
    headers: {
      Authorization: "Bearer ci-test-cron-secret",
    },
  });

  expect(
    response.ok(),
    `cron call failed (${response.status()}): ${await response.text()}`
  ).toBeTruthy();

  const payload = await response.json();
  expect(payload).toMatchObject({
    ok: true,
    skipped: true,
    reason: "ligdicash_provider_not_active",
  });
});
