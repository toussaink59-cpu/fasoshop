// @ts-check
import { test, expect } from "@playwright/test";

test.describe("Vérification d'e-mail", () => {
  test("lien avec jeton invalide -> redirige vers statut=invalide", async ({ request }) => {
    const r = await request.get(`/api/auth/verify-email?token=${"ab".repeat(32)}`, { maxRedirects: 0 });
    expect(r.status()).toBe(307);
    expect(r.headers()["location"]).toContain("/verifier-email?statut=invalide");
  });

  test("lien sans jeton -> statut=invalide", async ({ request }) => {
    const r = await request.get("/api/auth/verify-email", { maxRedirects: 0 });
    expect(r.status()).toBe(307);
    expect(r.headers()["location"]).toContain("statut=invalide");
  });

  test("renvoi du lien sans session -> 401", async ({ request }) => {
    const r = await request.post("/api/auth/resend-verification");
    expect(r.status()).toBe(401);
  });
});
