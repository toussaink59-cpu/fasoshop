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
}

test("le panier actualise le stock et bloque une quantité supérieure au disponible", async ({ page, request }) => {
  test.setTimeout(90_000);

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const buyerEmail = `buyer-stock-${suffix}@kimoxa.test`;
  const vendorEmail = `vendor-stock-${suffix}@kimoxa.test`;
  const productName = `StockLimit-${suffix}`;

  await createUser(request, {
    email: buyerEmail,
    role: "buyer",
    full_name: "Buyer Stock Test",
  });
  await createUser(request, {
    email: vendorEmail,
    role: "vendor",
    full_name: "Vendor Stock Test",
  });

  const productResponse = await request.post("/api/test-helpers/create-shop-product", {
    data: {
      vendorEmail,
      productName,
      price: 2500,
      stock: 4,
    },
  });
  expect(
    productResponse.ok(),
    `create-shop-product failed: ${await productResponse.text()}`
  ).toBeTruthy();
  const product = await productResponse.json();

  // Vérifie que le helper crée un produit réellement accessible avec le stock attendu.
  const initialStockResponse = await request.get(
    `${BASE_URL}/api/products/${encodeURIComponent(product.productId)}`
  );
  expect(
    initialStockResponse.ok(),
    `GET product detail failed (${initialStockResponse.status()}): ${await initialStockResponse.text()}`
  ).toBeTruthy();
  const initialStockData = await initialStockResponse.json();
  expect(initialStockData?.product?.stock_quantity).toBe(4);

  const login = await page.request.post(`${BASE_URL}/api/auth/login`, {
    data: { email: buyerEmail, password: PASSWORD },
  });
  expect(login.ok(), `login failed: ${await login.text()}`).toBeTruthy();

  const cartItem = {
    productId: product.productId,
    name: productName,
    price: 2500,
    shopId: product.shopId,
    shopName: "Boutique de test",
    offersDelivery: true,
    offersPickup: true,
    deliveryFee: 0,
    image: null,
    quantity: 5,
    stockQuantity: 99, // snapshot volontairement obsolète : le serveur doit le remplacer par 4.
  };

  const appOrigin = new URL(BASE_URL).origin;
  // Injecte le panier avant tout script de l'application sur /cart : le premier
  // useEffect de CartClient doit donc lire exactement cette valeur.
  await page.addInitScript(({ origin, item }) => {
    if (window.location.origin === origin && window.location.pathname === "/cart") {
      window.localStorage.setItem("fasoshop_cart", JSON.stringify([item]));
    }
  }, { origin: appOrigin, item: cartItem });

  const expectedProductPath = `/api/products/${String(product.productId)}`;
  const browserStockResponsePromise = page.waitForResponse((response) => {
    try {
      const url = new URL(response.url());
      return (
        url.origin === appOrigin &&
        url.pathname.replace(/\/+$/, "") === expectedProductPath &&
        response.request().method() === "GET"
      );
    } catch {
      return false;
    }
  }, { timeout: 15_000 });

  const cartPageResponse = await page.goto(`${BASE_URL}/cart`);
  expect(
    cartPageResponse?.ok(),
    `Cart page failed (${cartPageResponse?.status() ?? "no response"}).`
  ).toBeTruthy();
  await expect(page.getByRole("heading", { name: "Mon panier" })).toBeVisible();

  const storedCart = await page.evaluate(() => ({
    origin: window.location.origin,
    pathname: window.location.pathname,
    raw: window.localStorage.getItem("fasoshop_cart"),
  }));
  expect(
    storedCart.raw || "",
    `Panier absent après chargement. Origin=${storedCart.origin}, path=${storedCart.pathname}`
  ).toContain(productName);

  await expect(page.getByRole("link", { name: productName, exact: true })).toBeVisible();

  const browserStockResponse = await browserStockResponsePromise;
  expect(
    browserStockResponse.ok(),
    `Browser GET product detail failed (${browserStockResponse.status()}): ${await browserStockResponse.text()}`
  ).toBeTruthy();
  const browserStockData = await browserStockResponse.json();
  expect(browserStockData?.product?.stock_quantity).toBe(4);

  const stockWarning = page.getByText(
    "Stock disponible : 4. Réduisez la quantité à 4.",
    { exact: true }
  );
  await expect(stockWarning).toBeVisible();

  const plus = page.getByRole("button", {
    name: `Augmenter la quantité de ${productName}`,
  });
  const minus = page.getByRole("button", {
    name: `Diminuer la quantité de ${productName}`,
  });
  const checkout = page.getByRole("button", { name: /Valider la commande/ });

  await expect(plus).toBeDisabled();
  await expect(checkout).toBeDisabled();

  await minus.click();
  await expect(page.locator(".qty-stepper span[aria-live='polite']")).toHaveText("4");
  await expect(stockWarning).toHaveText("4 en stock");
  await expect(plus).toBeDisabled();
  await expect(checkout).toBeEnabled();
});
