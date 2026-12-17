// Préchauffage du serveur de test (`next dev`).
//
// En développement, Next compile chaque route à sa première requête (plusieurs
// secondes, parfois une coupure de connexion ECONNRESET pendant la compilation).
// Les premiers tests de la suite en faisaient les frais et devenaient instables.
// On compile donc les routes utilisées par la suite avant le premier test.
//
// Uniquement des requêtes non authentifiées et sans effet métier : elles reçoivent
// 401/403/400, ce qui suffit à compiler la route. Aucune échec n'est bloquant.
const PAGES = [
  "/", "/login", "/register", "/shop", "/cart", "/orders", "/account", "/favoris",
  "/verifier-email", "/vendor/dashboard", "/admin/dashboard", "/admin/payouts",
];

const API_GET = [
  "/api/products", "/api/categories", "/api/favorites", "/api/orders",
  "/api/vendor/dashboard", "/api/vendor/shop", "/api/vendor/payout-requests",
  "/api/vendor/revenue", "/api/admin/dashboard", "/api/admin/payouts",
  "/api/admin/shops", "/api/conversations",
];

const API_POST = [
  "/api/auth/login", "/api/auth/register", "/api/orders",
  "/api/test-helpers/create-user", "/api/test-helpers/create-shop-product",
];

async function hit(baseURL, path, init = {}) {
  const startedAt = Date.now();
  // Deux tentatives : la première peut être coupée pendant la compilation.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(new URL(path, baseURL), {
        redirect: "manual",
        signal: AbortSignal.timeout(120_000),
        ...init,
      });
      await response.arrayBuffer().catch(() => {});
      return { path, status: response.status, ms: Date.now() - startedAt };
    } catch (error) {
      if (attempt === 2) return { path, error: error?.cause?.code || error?.message || "erreur", ms: Date.now() - startedAt };
    }
  }
  return { path, error: "inconnu", ms: Date.now() - startedAt };
}

export async function warmUpServer(baseURL = "http://localhost:3001") {
  if (process.env.E2E_SKIP_WARMUP === "1") return;
  const startedAt = Date.now();
  const origin = { origin: new URL(baseURL).origin };
  const jobs = [
    ...PAGES.map((path) => () => hit(baseURL, path)),
    ...API_GET.map((path) => () => hit(baseURL, path)),
    ...API_POST.map((path) => () => hit(baseURL, path, {
      method: "POST",
      headers: { "content-type": "application/json", ...origin },
      body: "{}",
    })),
  ];

  // Compilation en petit parallélisme : plus rapide qu'en série, sans saturer `next dev`.
  const results = [];
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length > 0) results.push(await queue.shift()());
  }));

  const failed = results.filter((result) => result.error);
  console.log(`[warmup] ${results.length - failed.length}/${results.length} routes compilées en ${Math.round((Date.now() - startedAt) / 1000)} s`);
  for (const result of failed) console.warn(`[warmup] ${result.path} : ${result.error}`);
}
