// @ts-check
// L'ouverture d'un justificatif vendeur par un admin est journalisée ; un vendeur ou
// un acheteur ne peut pas l'ouvrir.
import { test, expect } from "@playwright/test";
import postgres from "postgres";

const PASSWORD = "Test1234!";
const stamp = Date.now();
// PNG 1x1 transparent.
const LEGACY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function withDatabase(callback) {
  const db = postgres(process.env.E2E_DATABASE_URL || process.env.DATABASE_URL, { max: 1, ssl: "require", connect_timeout: 15 });
  try { return await callback(db); } finally { await db.end(); }
}
async function createUser(request, role, label) {
  const email = `docaudit-${label}-${stamp}@kimoxa.test`;
  const r = await request.post("/api/test-helpers/create-user", { data: { email, password: PASSWORD, role, full_name: `Audit ${label}`, emailVerified: true } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return email;
}
async function login(request, email) {
  const r = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(r.status(), await r.text()).toBe(200);
}

test("ouverture d'une pièce vendeur : journalisée pour l'admin, refusée aux autres rôles", async ({ request }) => {
  const vendor = await createUser(request, "vendor", "v");
  const buyer = await createUser(request, "buyer", "b");
  const admin = await createUser(request, "admin", "a");
  const shopId = await withDatabase(async (db) => {
    const [u] = await db`SELECT id FROM users WHERE email = ${vendor}`;
    const [s] = await db`INSERT INTO shops (vendor_id, name, status, id_document_url) VALUES (${u.id}, ${"Boutique audit " + stamp}, 'pending', ${LEGACY_PNG}) RETURNING id`;
    return Number(s.id);
  });
  const url = `/api/admin/shops/${shopId}/documents/legacy`;

  await login(request, buyer);
  expect([401, 403]).toContain((await request.get(url)).status());
  await login(request, vendor);
  expect([401, 403]).toContain((await request.get(url)).status());

  await login(request, admin);
  const res = await request.get(url);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("image/png");
  expect(res.headers()["cache-control"]).toContain("no-store");

  const rows = await withDatabase((db) => db`
    SELECT a.action, a.resource_type, a.resource_id, u.email FROM security_audit_log a
    LEFT JOIN users u ON u.id = a.user_id
    WHERE a.action = 'verification_document_viewed' AND a.resource_id = ${shopId}`);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ resource_type: "shop_verification_document", email: admin });
});
