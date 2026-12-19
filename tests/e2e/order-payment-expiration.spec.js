import { test, expect } from "@playwright/test";
import { LEGAL_DOCUMENT_VERSIONS } from "../../lib/legal/documents.mjs";
import postgres from "postgres";

const BASE_URL = "http://localhost:3001";
const CRON_SECRET = process.env.CRON_SECRET || "ci-test-cron-secret";
const EXPECTED_NEON_BRANCH_ID = "br-plain-dawn-ab04q0h1";
const PASSWORD = "SecurePass42";

let db;

async function createUser(request, { email, role, full_name }) {
  const response = await request.post("/api/test-helpers/create-user", {
    data: { email, password: PASSWORD, role, full_name },
  });
  expect(response.ok(), `create-user failed: ${await response.text()}`).toBeTruthy();
}

async function login(request, email) {
  const response = await request.post("/api/auth/login", {
    data: { email, password: PASSWORD },
  });
  expect(response.ok(), `login failed: ${await response.text()}`).toBeTruthy();
}

async function createOrder(request, buyerEmail, productId) {
  await login(request, buyerEmail);
  const response = await request.post("/api/orders", {
    data: {
      items: [{ productId, quantity: 1 }],
      phone: "+22670000000",
      paymentMethod: "mobile_money",
      deliveryMethod: "pickup",
      acceptCgv: true,
      cgvVersion: LEGAL_DOCUMENT_VERSIONS.cgv,
    },
  });
  expect(response.ok(), `order creation failed: ${await response.text()}`).toBeTruthy();
  return (await response.json()).order;
}

async function runExpiryCron(request) {
  return request.get("/api/cron/expire-orders", {
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
    failOnStatusCode: false,
  });
}

async function forceExpired(orderId) {
  await db`
    UPDATE orders
    SET expires_at = NOW() - INTERVAL '1 second'
    WHERE id = ${orderId}
  `;
}

test.describe("expiration des commandes impayées après 24 h", () => {
  test.beforeAll(async () => {
    const databaseUrl = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL E2E absente : test annulé.");
    db = postgres(databaseUrl, { max: 1, ssl: "require", connect_timeout: 15 });
    const [identity] = await db`
      SELECT current_setting('neon.branch_id', true) AS branch_id
    `;
    if (identity?.branch_id !== EXPECTED_NEON_BRANCH_ID) {
      await db.end();
      db = null;
      throw new Error("Cible Neon refusée : test autorisé uniquement sur la branche ci-tests.");
    }
    const [outbox] = await db`
      SELECT to_regclass('public.order_payment_expiration_emails') AS table_name
    `;
    if (!outbox?.table_name) throw new Error("Migration 049 absente de la base CI.");
  });

  test.afterAll(async () => {
    if (db) await db.end();
  });

  test("annule, restaure le stock et envoie un seul e-mail à l'acheteur", async ({ request }) => {
    test.setTimeout(90_000);
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const buyerEmail = `buyer-expiry-${suffix}@kimoxa.test`;
    const vendorEmail = `vendor-expiry-${suffix}@kimoxa.test`;

    await createUser(request, { email: buyerEmail, role: "buyer", full_name: "Buyer Expiry Test" });
    await createUser(request, { email: vendorEmail, role: "vendor", full_name: "Vendor Expiry Test" });

    const productResponse = await request.post("/api/test-helpers/create-shop-product", {
      data: { vendorEmail, productName: `Expiry-${suffix}`, price: 2500, stock: 10 },
    });
    expect(productResponse.ok(), await productResponse.text()).toBeTruthy();
    const product = await productResponse.json();

    const order = await createOrder(request, buyerEmail, product.productId);
    expect(order.status).toBe("pending");
    const timeToExpiry = new Date(order.expires_at).getTime() - Date.now();
    expect(timeToExpiry).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(timeToExpiry).toBeLessThan(25 * 60 * 60 * 1000);

    await forceExpired(order.id);
    const firstCron = await runExpiryCron(request);
    expect(firstCron.status()).toBe(200);
    expect((await firstCron.json()).expiredCount).toBe(1);

    const [cancelled] = await db`
      SELECT status FROM orders WHERE id = ${order.id}
    `;
    expect(cancelled.status).toBe("cancelled");

    const [stock] = await db`
      SELECT stock_quantity FROM products WHERE id = ${product.productId}
    `;
    expect(Number(stock.stock_quantity)).toBe(10);

    const [mail] = await db`
      SELECT COUNT(*)::int AS count, MIN(sent_at) AS sent_at
      FROM order_payment_expiration_emails
      WHERE order_id = ${order.id}
    `;
    expect(mail.count).toBe(1);
    expect(mail.sent_at).toBeTruthy();

    const secondCron = await runExpiryCron(request);
    expect(secondCron.status()).toBe(200);
    const [duplicateMail] = await db`
      SELECT COUNT(*)::int AS count
      FROM order_payment_expiration_emails
      WHERE order_id = ${order.id}
    `;
    expect(duplicateMail.count).toBe(1);
  });

  test("ne ferme pas une commande qui a une tentative de paiement non résolue", async ({ request }) => {
    test.setTimeout(90_000);
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const buyerEmail = `buyer-review-${suffix}@kimoxa.test`;
    const vendorEmail = `vendor-review-${suffix}@kimoxa.test`;

    await createUser(request, { email: buyerEmail, role: "buyer", full_name: "Buyer Review Test" });
    await createUser(request, { email: vendorEmail, role: "vendor", full_name: "Vendor Review Test" });
    const productResponse = await request.post("/api/test-helpers/create-shop-product", {
      data: { vendorEmail, productName: `Review-${suffix}`, price: 2500, stock: 10 },
    });
    expect(productResponse.ok(), await productResponse.text()).toBeTruthy();
    const product = await productResponse.json();

    const order = await createOrder(request, buyerEmail, product.productId);
    const paymentStart = await request.post(`/api/orders/${order.id}/pay`);
    expect(paymentStart.ok(), await paymentStart.text()).toBeTruthy();

    await forceExpired(order.id);
    const heldCron = await runExpiryCron(request);
    expect(heldCron.status()).toBe(200);
    const [stillPending] = await db`
      SELECT status FROM orders WHERE id = ${order.id}
    `;
    expect(stillPending.status).toBe("pending");

    await db`
      UPDATE payments
      SET status = 'failed', updated_at = NOW()
      WHERE order_id = ${order.id} AND status = 'initiated'
    `;
    const finalCron = await runExpiryCron(request);
    expect(finalCron.status()).toBe(200);

    const [cancelled] = await db`
      SELECT status FROM orders WHERE id = ${order.id}
    `;
    expect(cancelled.status).toBe("cancelled");
    const [mail] = await db`
      SELECT COUNT(*)::int AS count, MIN(sent_at) AS sent_at
      FROM order_payment_expiration_emails
      WHERE order_id = ${order.id}
    `;
    expect(mail.count).toBe(1);
    expect(mail.sent_at).toBeTruthy();
  });
});
