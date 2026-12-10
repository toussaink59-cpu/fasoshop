// @ts-check
// Parcours authentifiés réels (cookie JWT émis par /api/auth/login) pour les
// trois rôles. Garantit que le contrôle central de session (proxy.js) laisse
// passer un compte valide et bloque tout le reste.
import { test, expect } from "@playwright/test";
import postgres from "postgres";

const PASSWORD = "Test1234!";
const stamp = Date.now();

async function withDatabase(callback) {
  const url = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("E2E_DATABASE_URL manquant");
  const db = postgres(url, { max: 1, ssl: "require", connect_timeout: 15 });
  try { return await callback(db); } finally { await db.end(); }
}

async function createUser(request, role, label) {
  const email = `session-${label}-${stamp}@kimoxa.test`;
  const r = await request.post("/api/test-helpers/create-user", {
    data: { email, password: PASSWORD, role, full_name: `Session ${label}`, emailVerified: true },
  });
  expect(r.ok(), "create-user: " + (await r.text())).toBeTruthy();
  return email;
}

async function login(request, email) {
  const r = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(r.status(), "login: " + (await r.text())).toBe(200);
}

async function activeShopFor(email) {
  await withDatabase(async (db) => {
    const [u] = await db`SELECT id FROM users WHERE email = ${email}`;
    // Le vendeur vient d'être créé pour ce test : une insertion simple suffit.
    // Ne pas supposer que l'index unique de vendor_id existe sur toutes les bases CI.
    await db`
      INSERT INTO shops (vendor_id, name, status)
      VALUES (${u.id}, ${"Boutique session " + stamp}, 'active')
    `;
  });
}

/** Une réponse de refus d'accès du proxy est un JSON {error:"Accès refusé."}. */
async function expectNotDenied(res, label) {
  const body = await res.text();
  expect(res.status(), `${label} -> ${res.status()} ${body.slice(0, 120)}`).toBe(200);
  expect(body).not.toContain('"error":"Accès refusé."');
}

test.describe("Contrôle central de session — trois rôles", () => {
  test("acheteur : compte, favoris, commandes", async ({ request }) => {
    const email = await createUser(request, "buyer", "acheteur");
    await login(request, email);
    for (const path of ["/account", "/favoris", "/orders"]) {
      await expectNotDenied(await request.get(path, { maxRedirects: 0 }), path);
    }
    await expectNotDenied(await request.get("/api/favorites"), "/api/favorites");
    // Un acheteur ne passe ni côté vendeur ni côté admin.
    expect((await request.get("/api/admin/dashboard")).status()).toBe(403);
    expect((await request.get("/api/vendor/dashboard")).status()).toBe(403);
  });

  test("vendeur : tableau de bord, boutique", async ({ request }) => {
    const email = await createUser(request, "vendor", "vendeur");
    await activeShopFor(email);
    await login(request, email);
    await expectNotDenied(await request.get("/vendor/dashboard", { maxRedirects: 0 }), "/vendor/dashboard");
    await expectNotDenied(await request.get("/api/vendor/dashboard"), "/api/vendor/dashboard");
    await expectNotDenied(await request.get("/api/vendor/shop"), "/api/vendor/shop");
    expect((await request.get("/api/admin/dashboard")).status()).toBe(403);
  });

  test("administrateur : tableau de bord, commandes", async ({ request }) => {
    const email = await createUser(request, "admin", "admin");
    await login(request, email);
    await expectNotDenied(await request.get("/admin/dashboard", { maxRedirects: 0 }), "/admin/dashboard");
    await expectNotDenied(await request.get("/api/admin/dashboard"), "/api/admin/dashboard");
    await expectNotDenied(await request.get("/admin/orders", { maxRedirects: 0 }), "/admin/orders");
  });

  test("sans session : refus, et un en-tête x-user-id forgé ne sert à rien", async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    const forged = await anon.get("/api/favorites", { headers: { "x-user-id": "1", "x-user-role": "admin" } });
    expect(forged.status()).toBe(401);
    expect((await anon.get("/api/admin/dashboard")).status()).toBe(401);
    const page = await anon.get("/account", { maxRedirects: 0 });
    expect([301, 302, 303, 307, 308]).toContain(page.status());
    await anon.dispose();
  });

  test("jeton d'un compte suspendu : refusé immédiatement", async ({ request }) => {
    const email = await createUser(request, "buyer", "suspendu");
    await login(request, email);
    await expectNotDenied(await request.get("/api/favorites"), "avant suspension");
    await withDatabase((db) => db`UPDATE users SET status = 'suspended' WHERE email = ${email}`);
    const after = await request.get("/api/favorites");
    expect([401, 403]).toContain(after.status());
  });
});
