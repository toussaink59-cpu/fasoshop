import { test, expect } from "@playwright/test";

const scheduledCronRoutes = [
  "/api/cron/expire-orders",
  "/api/cron/auto-confirm",
  "/api/cron/cleanup-reset-tokens",
];

test.describe("Vercel Cron GET endpoints", () => {
  for (const route of scheduledCronRoutes) {
    test(`${route} accepte GET et refuse une requête sans CRON_SECRET`, async ({ request }) => {
      const response = await request.get(route, { failOnStatusCode: false });

      // 401 prouve que le handler GET est atteint et que le secret reste obligatoire.
      // Un 405 signalerait que Vercel Cron ne peut pas exécuter cette tâche.
      expect(response.status()).toBe(401);
      const body = await response.json();
      expect(body.error).toBeTruthy();
    });
  }
});
