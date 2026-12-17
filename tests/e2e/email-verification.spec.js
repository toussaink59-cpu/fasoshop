import { getRequiredLegalDocuments } from "../../lib/legal/documents.mjs";
// @ts-check
import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import postgres from "postgres";

async function createTestUser(request, { email, emailVerified = false }) {
  const r = await request.post("/api/test-helpers/create-user", {
    data: { email, password: "Test1234!", role: "buyer", full_name: "Email Verification Test", emailVerified },
  });
  expect(r.ok(), "create-user failed: " + await r.text()).toBeTruthy();
  return r.json();
}

async function withDatabase(callback) {
  const url = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("E2E_DATABASE_URL manquant");
  const db = postgres(url, { max: 1, ssl: "require", connect_timeout: 15 });
  try { return await callback(db); } finally { await db.end(); }
}

test.describe("Vérification obligatoire de l'adresse e-mail", () => {
  test("un compte explicitement autorisé fonctionne seulement sur la Preview et la branche de test", async ({ request }) => {
    const email = "preview-test-access@kimoxa.test";
    await createTestUser(request, { email, emailVerified: false });

    const login = await request.post("/api/auth/login", { data: { email, password: "Test1234!" } });
    expect(login.status()).toBe(200);
    const loginBody = await login.json();
    expect(loginBody.emailVerified).toBe(false);
    expect(loginBody.emailVerificationSatisfied).toBe(true);

    const me = await request.get("/api/auth/me");
    const meBody = await me.json();
    expect(meBody.user.email_verified_at).toBeNull();
    expect(meBody.user.email_verification_satisfied).toBe(true);

    const privateApi = await request.get("/api/notifications");
    const privateApiBody = await privateApi.json().catch(() => ({}));
    expect(privateApiBody.code).not.toBe("EMAIL_NOT_VERIFIED");

    const privatePage = await request.get("/account", { maxRedirects: 0 });
    expect(privatePage.status()).toBe(200);
    expect(privatePage.headers().location || "").not.toContain("/verifier-email");
  });

  test("une inscription sans acceptation versionnée est refusée", async ({ request }) => {
    const response = await request.post("/api/auth/register", {
      data: {
        firstName: "Test", lastName: "Sans acceptation", email: "no-legal-" + Date.now() + "@example.invalid",
        password: "Test1234!", confirmPassword: "Test1234!", phone: "+22670000000",
        role: "buyer", dateOfBirth: "1990-01-01", nationalityCode: "BF",
        countryOfResidenceCode: "BF", agreeTerms: true,
      },
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toContain("documents légaux");
  });
  test("une inscription non vérifiée reste bloquée jusqu'à confirmation explicite", async ({ request }) => {
    const email = "adresse-inexistante-" + Date.now() + "@example.invalid";
    const register = await request.post("/api/auth/register", {
      data: {
        firstName: "Test", lastName: "Non vérifié", email,
        password: "Test1234!", confirmPassword: "Test1234!", phone: "+22670000000",
        role: "buyer", dateOfBirth: "1990-01-01", nationalityCode: "BF",
        countryOfResidenceCode: "BF", agreeTerms: true,
        acceptedDocuments: getRequiredLegalDocuments("buyer").map(({ key, version }) => ({ key, version })),
      },
    });
    expect(register.status()).toBe(201);
    const registration = await register.json();
    expect(registration.emailVerificationRequired).toBe(true);
    expect(registration.emailVerified).toBe(false);
    expect(registration.emailSent).toBe(true);
    expect(registration.verificationUrl).toBeTruthy();

    const me = await request.get("/api/auth/me");
    const meBody = await me.json();
    expect(meBody.user.email_verified_at).toBeNull();
    expect(meBody.user.email_verification_satisfied).toBe(false);
    const privateApi = await request.get("/api/notifications");
    expect(privateApi.status()).toBe(403);
    expect((await privateApi.json()).code).toBe("EMAIL_NOT_VERIFIED");

    const privatePage = await request.get("/admin/dashboard", { maxRedirects: 0 });
    expect(privatePage.status()).toBe(307);
    expect(privatePage.headers().location).toContain("/verifier-email?statut=attente");

    for (const path of ["/favoris", "/sandbox-pay"]) {
      const page = await request.get(path, { maxRedirects: 0 });
      expect(page.status(), path).toBe(307);
      expect(page.headers().location, path).toContain("/verifier-email?statut=attente");
    }

    const privateApis = [
      await request.post("/api/push/subscribe", { data: {} }),
      await request.post("/api/push/unsubscribe", { data: {} }),
      await request.post("/api/sandbox/simulate", { data: {} }),
    ];
    for (const response of privateApis) {
      expect(response.status()).toBe(403);
      expect((await response.json()).code).toBe("EMAIL_NOT_VERIFIED");
    }

    const token = new URL(registration.verificationUrl).searchParams.get("token");
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    const preview = await request.get("/api/auth/verify-email?token=" + token, { maxRedirects: 0 });
    expect(preview.status()).toBe(307);
    expect(preview.headers().location).toContain("/verifier-email?token=" + token);
    expect((await (await request.get("/api/auth/me")).json()).user.email_verified_at).toBeNull();

    const confirm = await request.post("/api/auth/verify-email", { form: { token }, maxRedirects: 0 });
    expect(confirm.status()).toBe(303);
    expect(confirm.headers().location).toContain("/verifier-email?statut=ok");
    expect((await (await request.get("/api/auth/me")).json()).user.email_verified_at).toBeTruthy();

    const reuse = await request.post("/api/auth/verify-email", { form: { token }, maxRedirects: 0 });
    expect(reuse.status()).toBe(303);
    expect(reuse.headers().location).toContain("/verifier-email?statut=invalide");
  });

  test("un jeton expiré ne vérifie jamais le compte", async ({ request }) => {
    const user = await createTestUser(request, { email: "expired-" + Date.now() + "@test.invalid", emailVerified: false });
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    await withDatabase((db) => db.unsafe(
      "INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() - interval '1 minute')",
      [user.userId, tokenHash]
    ));
    const response = await request.post("/api/auth/verify-email", { form: { token: rawToken }, maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers().location).toContain("/verifier-email?statut=invalide");
  });

  test("un format d'e-mail invalide est rejeté avant la création du compte", async ({ request }) => {
    const response = await request.post("/api/auth/register", {
      data: {
        firstName: "Test", lastName: "Email", email: "pas-une-adresse",
        password: "Test1234!", confirmPassword: "Test1234!", phone: "+22670000000",
        role: "buyer", dateOfBirth: "1990-01-01", nationalityCode: "BF",
        countryOfResidenceCode: "BF", agreeTerms: true,
        acceptedDocuments: getRequiredLegalDocuments("buyer").map(({ key, version }) => ({ key, version })),
      },
    });
    expect(response.status()).toBe(400);
  });

  test("un compte non vérifié peut demander le renvoi du lien après connexion", async ({ request }) => {
    const email = "resend-" + Date.now() + "@test.invalid";
    await createTestUser(request, { email, emailVerified: false });
    const login = await request.post("/api/auth/login", { data: { email, password: "Test1234!" } });
    expect(login.status()).toBe(200);
    expect((await login.json()).emailVerified).toBe(false);
    const resend = await request.post("/api/auth/resend-verification");
    expect(resend.status()).toBe(200);
    expect((await resend.json()).ok).toBe(true);
  });

  test("renvoi du lien sans session -> 401", async ({ request }) => {
    const r = await request.post("/api/auth/resend-verification");
    expect(r.status()).toBe(401);
  });
});
