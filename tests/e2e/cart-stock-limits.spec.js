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

  // Vérifie que le produit de test est public et expose bien 4 unités.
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

  // Utilise le vrai parcours d'ajout : le format localStorage est donc celui
  // effectivement produit par addToCart(product), pas une fixture reconstruite.
  await page.goto(`${BASE_URL}/shop/${encodeURIComponent(product.productId)}`);
  await expect(page.getByRole("heading", { name: productName, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ajouter au panier", exact: true }).click();

  const seededCart = await page.evaluate(() => {
    const cart = JSON.parse(localStorage.getItem("fasoshop_cart") || "[]");
    return cart;
  });
  expect(seededCart).toHaveLength(1);
  expect(String(seededCart[0].productId)).toBe(String(product.productId));

  // Simule un ancien panier conservé avant une diminution du stock serveur.
  await page.evaluate((productId) => {
    const cart = JSON.parse(localStorage.getItem("fasoshop_cart") || "[]");
    const item = cart.find((entry) => String(entry.productId) === String(productId));
    if (!item) throw new Error("Le produit ajouté depuis la fiche est absent du panier local.");
    item.quantity = 5;
    item.stockQuantity = 99;
    localStorage.setItem("fasoshop_cart", JSON.stringify(cart));
  }, product.productId);

  const expectedProductPath = `/api/products/${String(product.productId)}`;
  const appOrigin = new URL(BASE_URL).origin;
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
  // La requête part après hydratation de /cart ; au premier accès, `next dev`
  // compile d'abord la route (~10 s mesurés en local, davantage sur un runner CI).
  // Le délai laisse passer cette compilation sans modifier ce que le test vérifie.
  }, { timeout: 60_000 });

  const cartPageResponse = await page.goto(`${BASE_URL}/cart`);
  expect(
    cartPageResponse?.ok(),
    `Cart page failed (${cartPageResponse?.status() ?? "no response"}).`
  ).toBeTruthy();
  await expect(page.getByRole("heading", { name: "Mon panier" })).toBeVisible();

  const browserStockResponse = await browserStockResponsePromise;
  expect(
    browserStockResponse.ok(),
    `Browser GET product detail failed (${browserStockResponse.status()}): ${await browserStockResponse.text()}`
  ).toBeTruthy();
  const browserStockData = await browserStockResponse.json();
  expect(browserStockData?.product?.stock_quantity).toBe(4);

  await expect(page.getByRole("link", { name: productName, exact: true })).toBeVisible();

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
  // Le message de stock est le même élément <small role="status"> : son texte change,
  // d'où un locator sur le rôle plutôt que sur l'ancien texte.
  await expect(page.locator("small[role='status']").filter({ hasText: "en stock" })).toHaveText("4 en stock");
  await expect(plus).toBeDisabled();

  // Le stock est désormais valide, mais la commande reste bloquée tant que les CGV
  // ne sont pas acceptées (exigence de conformité).
  await expect(checkout).toBeDisabled();
  await page.getByRole("checkbox", { name: /Conditions générales de vente/ }).check();
  await expect(checkout).toBeEnabled();
});
