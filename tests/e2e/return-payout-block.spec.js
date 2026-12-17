// @ts-check
// Un retour actif (submitted / under_review / accepted) gèle le retrait des fonds,
// y compris quand la vente est déjà au statut `released`. Parcours réels par API
// (acheteur, vendeur, admin) ; aucune transaction de paiement réelle ni simulée :
// les ventes sont semées en base de test.
import { test, expect } from "@playwright/test";
import postgres from "postgres";

const PASSWORD = "Test1234!";
const stamp = Date.now();
let counter = 0;

async function withDatabase(callback) {
  const url = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("E2E_DATABASE_URL manquant");
  const db = postgres(url, { max: 1, ssl: "require", connect_timeout: 15 });
  try { return await callback(db); } finally { await db.end(); }
}

async function createUser(request, role, label) {
  const email = `retpay-${label}-${stamp}-${counter++}@kimoxa.test`;
  const r = await request.post("/api/test-helpers/create-user", {
    data: { email, password: PASSWORD, role, full_name: `Retour ${label}`, emailVerified: true },
  });
  expect(r.ok(), "create-user: " + (await r.text())).toBeTruthy();
  return email;
}

async function login(request, email) {
  const r = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(r.status(), "login: " + (await r.text())).toBe(200);
}

const json = (data) => ({ data, headers: { origin: "http://localhost:3001" } });

/** Boutique active + une vente Mobile Money payée, livrée et déjà libérée (5 000 FCFA nets). */
async function seedReleasedSale(request, vendorEmail, buyerEmail) {
  const r = await request.post("/api/test-helpers/create-shop-product", {
    data: { vendorEmail, productName: `Retour-${stamp}-${counter++}`, price: 5400, stock: 5 },
  });
  expect(r.ok(), "create-shop-product: " + (await r.text())).toBeTruthy();
  const { shopId, productId } = await r.json();
  return withDatabase(async (db) => {
    await db`UPDATE shops SET status = 'active', mobile_money_number = '70000000', mobile_money_provider = 'orange_money' WHERE id = ${shopId}`;
    const [buyer] = await db`SELECT id FROM users WHERE email = ${buyerEmail}`;
    const [order] = await db`
      INSERT INTO orders (buyer_id, status, payment_method, payment_status, total)
      VALUES (${buyer.id}, 'delivered', 'mobile_money', 'paid', 5400) RETURNING id`;
    await db`INSERT INTO order_items (order_id, product_id, quantity, price_at_purchase) VALUES (${order.id}, ${productId}, 1, 5400)`;
    await db`INSERT INTO payments (order_id, provider, transaction_id, status, amount)
             VALUES (${order.id}, 'sandbox', ${"retpay-" + stamp + "-" + order.id}, 'success', 5400)`;
    const [ledger] = await db`
      INSERT INTO shop_commission_ledger
        (shop_id, order_id, gross_amount, commission_amount, payout_amount,
         delivery_status, payout_status, status, handover_notified_at, auto_release_at, payout_released_at)
      VALUES (${shopId}, ${order.id}, 5400, 400, 5000,
              'delivered', 'released', 'due', NOW() - INTERVAL '4 days', NOW() - INTERVAL '1 day', NOW())
      RETURNING id`;
    return { shopId: Number(shopId), orderId: Number(order.id), ledgerId: Number(ledger.id) };
  });
}

async function requestReturn(request, buyerEmail, sale) {
  await login(request, buyerEmail);
  const r = await request.post(`/api/orders/${sale.orderId}/return-request`, json({
    shopId: sale.shopId, requestType: "defect", reason: "Le produit reçu est défectueux.",
  }));
  expect(r.status(), "return-request: " + (await r.text())).toBe(200);
  return r.json();
}

test.describe("Retour actif et retrait des fonds", () => {
  test("retour après libération : retrait refusé, puis accepté une fois la demande rejetée", async ({ request }) => {
    const vendor = await createUser(request, "vendor", "v1");
    const buyer = await createUser(request, "buyer", "b1");
    const admin = await createUser(request, "admin", "a1");
    const sale = await seedReleasedSale(request, vendor, buyer);

    const ret = await requestReturn(request, buyer, sale);
    expect(ret.message).toContain("suspendu");

    // Le vendeur ne peut pas retirer des fonds frappés d'une demande de retour active.
    await login(request, vendor);
    const blocked = await request.post("/api/vendor/payout-requests", json({}));
    expect(blocked.status(), await blocked.text()).toBe(409);
    expect(await withDatabase((db) => db`SELECT payout_request_id FROM shop_commission_ledger WHERE id = ${sale.ledgerId}`))
      .toMatchObject([{ payout_request_id: null }]);

    // L'admin rejette la demande : les fonds redeviennent retirables.
    await login(request, admin);
    const [{ id: returnId }] = await withDatabase((db) => db`SELECT id FROM order_return_requests WHERE order_id = ${sale.orderId}`);
    const rejected = await request.patch(`/api/admin/returns/${returnId}`, json({ action: "reject", notes: "Demande non justifiée après examen." }));
    expect(rejected.status(), await rejected.text()).toBe(200);

    await login(request, vendor);
    const allowed = await request.post("/api/vendor/payout-requests", json({}));
    expect(allowed.status(), await allowed.text()).toBe(201);
  });

  test("retour ouvert après la demande de retrait : le versement admin est refusé et visible comme suspendu", async ({ request }) => {
    const vendor = await createUser(request, "vendor", "v2");
    const buyer = await createUser(request, "buyer", "b2");
    const admin = await createUser(request, "admin", "a2");
    const sale = await seedReleasedSale(request, vendor, buyer);

    await login(request, vendor);
    const created = await request.post("/api/vendor/payout-requests", json({}));
    expect(created.status(), await created.text()).toBe(201);

    await requestReturn(request, buyer, sale);

    await login(request, admin);
    const pay = await request.post(`/api/admin/payouts/${sale.ledgerId}`, json({
      amountPaid: 5000, paymentMethod: "cash", transactionReference: `RETPAY${stamp}${sale.ledgerId}`,
    }));
    expect(pay.status(), await pay.text()).toBe(409);
    const [ledger] = await withDatabase((db) => db`SELECT payout_status FROM shop_commission_ledger WHERE id = ${sale.ledgerId}`);
    expect(ledger.payout_status).toBe("released");

    const list = await request.get("/api/admin/payouts?limit=200");
    expect(list.status()).toBe(200);
    const row = (await list.json()).payouts.find((p) => Number(p.id) === sale.ledgerId);
    expect(row?.return_blocked).toBe(true);
  });

  test("litige ouvert : le versement admin est refusé et la vente reste visible comme suspendue", async ({ request }) => {
    const vendor = await createUser(request, "vendor", "v3");
    const buyer = await createUser(request, "buyer", "b3");
    const admin = await createUser(request, "admin", "a3");
    const sale = await seedReleasedSale(request, vendor, buyer);

    await login(request, vendor);
    const created = await request.post("/api/vendor/payout-requests", json({}));
    expect(created.status(), await created.text()).toBe(201);
    await withDatabase((db) => db`UPDATE orders SET dispute_open = TRUE WHERE id = ${sale.orderId}`);

    await login(request, admin);
    const pay = await request.post(`/api/admin/payouts/${sale.ledgerId}`, json({
      amountPaid: 5000, paymentMethod: "cash", transactionReference: `LITIGE${stamp}${sale.ledgerId}`,
    }));
    expect(pay.status(), await pay.text()).toBe(409);

    const list = await request.get("/api/admin/payouts?limit=200");
    const row = (await list.json()).payouts.find((p) => Number(p.id) === sale.ledgerId);
    expect(row?.dispute_blocked).toBe(true);
  });
});
