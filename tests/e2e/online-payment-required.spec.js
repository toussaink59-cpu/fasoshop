import { test, expect } from "@playwright/test";

const PASSWORD = "SecurePass42";
const BASE_URL = "http://localhost:3001";

async function createUser(request, { email, role, full_name }) {
  const response = await request.post("/api/test-helpers/create-user", {
    data: { email, password: PASSWORD, role, full_name },
  });
  expect(
    response.ok(),
    `create-user failed (${response.status()}): ${await response.text()}`
  ).toBeTruthy();
  return response.json();
}

async function login(request, email) {
  const response = await request.post("/api/auth/login", {
    data: { email, password: PASSWORD },
  });
  expect(
    response.ok(),
    `login failed (${response.status()}): ${await response.text()}`
  ).toBeTruthy();
}

test("checkout en ligne : COD refusé, commande masquée avant paiement puis visible après webhook sandbox", async ({ request }) => {
  test.setTimeout(90_000);

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const buyerEmail = `buyer-online-${suffix}@kimoxa.test`;
  const vendorEmail = `vendor-online-${suffix}@kimoxa.test`;

  await createUser(request, {
    email: buyerEmail,
    role: "buyer",
    full_name: "Buyer Online Test",
  });
  await createUser(request, {
    email: vendorEmail,
    role: "vendor",
    full_name: "Vendor Online Test",
  });

  const productResponse = await request.post("/api/test-helpers/create-shop-product", {
    data: {
      vendorEmail,
      productName: `OnlineOnly-${suffix}`,
      price: 2500,
      stock: 10,
    },
  });
  expect(
    productResponse.ok(),
    `create-shop-product failed: ${await productResponse.text()}`
  ).toBeTruthy();
  const product = await productResponse.json();

  // 1. Le paiement à la livraison est refusé côté serveur, pas seulement masqué dans l'UI.
  await login(request, buyerEmail);
  const codResponse = await request.post("/api/orders", {
    data: {
      items: [{ productId: product.productId, quantity: 1 }],
      phone: "+22670000000",
      paymentMethod: "cod",
      deliveryMethod: "pickup",
    },
  });
  expect(codResponse.status()).toBe(400);

  // 2. Une commande Mobile Money reste non confirmée à sa création.
  const orderResponse = await request.post("/api/orders", {
    data: {
      items: [{ productId: product.productId, quantity: 1 }],
      phone: "+22670000000",
      paymentMethod: "mobile_money",
      deliveryMethod: "pickup",
    },
  });
  expect(
    orderResponse.ok(),
    `order creation failed: ${await orderResponse.text()}`
  ).toBeTruthy();
  const order = (await orderResponse.json()).order;
  expect(order?.id).toBeTruthy();
  expect(order.status).toBe("pending");

  // 3. Le vendeur ne voit pas la commande et ne peut pas l'expédier avant paiement.
  await login(request, vendorEmail);
  const beforePayment = await request.get("/api/vendor/orders");
  expect(beforePayment.ok()).toBeTruthy();
  const beforeData = await beforePayment.json();
  expect(
    (beforeData.items || []).some((item) => Number(item.order_id) === Number(order.id))
  ).toBe(false);

  const earlyShip = await request.patch(`/api/vendor/orders/${order.id}`, {
    data: { status: "shipped" },
  });
  expect(earlyShip.status()).toBe(409);

  // 4. L'acheteur ne peut pas confirmer une réception avant paiement.
  await login(request, buyerEmail);
  const earlyReceipt = await request.post(`/api/orders/${order.id}/confirm-receipt`, {
    data: { shopId: product.shopId },
  });
  expect(earlyReceipt.status()).toBe(409);

  // 5. Démarrer une session de paiement sandbox et simuler le webhook signé.
  const paymentStart = await request.post(`/api/orders/${order.id}/pay`);
  expect(
    paymentStart.ok(),
    `payment initiation failed: ${await paymentStart.text()}`
  ).toBeTruthy();
  const paymentData = await paymentStart.json();
  expect(paymentData.provider).toBe("sandbox");
  expect(paymentData.paymentUrl).toBeTruthy();

  const paymentUrl = new URL(paymentData.paymentUrl);
  expect(paymentUrl.pathname).toBe("/sandbox-pay");
  const transactionId = paymentUrl.searchParams.get("transaction_id");
  const sandboxToken = paymentUrl.searchParams.get("sandbox_token");
  const amount = Number(paymentUrl.searchParams.get("amount"));
  expect(transactionId).toBeTruthy();
  expect(sandboxToken).toBeTruthy();
  expect(Number.isFinite(amount) && amount > 0).toBe(true);

  const simulated = await request.post("/api/sandbox/simulate", {
    headers: {
      Origin: BASE_URL,
      "x-sandbox-capability": sandboxToken,
    },
    data: {
      transaction_id: transactionId,
      status: "success",
      amount,
    },
  });
  expect(
    simulated.status(),
    `sandbox simulation failed: ${await simulated.text()}`
  ).toBe(200);

  // 6. Après le webhook confirmé, la commande devient visible au vendeur.
  await login(request, vendorEmail);
  const afterPayment = await request.get("/api/vendor/orders");
  expect(afterPayment.ok()).toBeTruthy();
  const afterData = await afterPayment.json();
  expect(
    (afterData.items || []).some((item) => Number(item.order_id) === Number(order.id))
  ).toBe(true);
});
