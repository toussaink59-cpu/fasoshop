import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";

// POST /api/promos/validate
// Vérifie un code à partir des prix et boutiques réellement enregistrés.
// Le montant définitif est recalculé et verrouillé dans POST /api/orders.
export async function POST(request) {
  if (!sameOrigin(request)) {
    return Response.json({ valid: false, error: "Origine non autorisée." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user || user.role !== "buyer") {
    return Response.json({ valid: false, error: "Connectez-vous comme acheteur pour utiliser un code promo." }, { status: 401 });
  }

  const ipAllowed = await rateLimit(`promo-validate:ip:${clientKey(request)}`, { limit: 30, windowMs: 60_000 });
  const userAllowed = await rateLimit(`promo-validate:user:${user.id}`, { limit: 20, windowMs: 60_000 });
  if (!ipAllowed || !userAllowed) {
    return Response.json({ valid: false, error: "Trop de vérifications. Réessayez dans une minute." }, { status: 429 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 16 * 1024) {
    return Response.json({ valid: false, error: "Requête trop volumineuse." }, { status: 413 });
  }

  const body = await request.json().catch(() => null);
  const code = String(body?.code || "").trim().toUpperCase();
  const items = body?.items;

  if (!code || code.length > 64 || !Array.isArray(items) || items.length === 0 || items.length > 50) {
    return Response.json({ valid: false, error: "Données invalides." }, { status: 400 });
  }

  const normalizedItems = [];
  for (const item of items) {
    const productId = Number(item?.product_id);
    const quantity = Number(item?.quantity);
    if (!Number.isSafeInteger(productId) || productId <= 0 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return Response.json({ valid: false, error: "Articles du panier invalides." }, { status: 400 });
    }
    normalizedItems.push({ productId, quantity });
  }

  try {
    const uniqueIds = [...new Set(normalizedItems.map((item) => item.productId))];
    const products = await sql`
      SELECT p.id, p.shop_id, p.price, p.status AS product_status,
             s.status AS shop_status
      FROM products p
      JOIN shops s ON s.id = p.shop_id
      WHERE p.id = ANY(${uniqueIds}::int[])
    `;

    if (products.length !== uniqueIds.length || products.some((p) => p.product_status !== "active" || p.shop_status !== "active")) {
      return Response.json({ valid: false, error: "Un ou plusieurs produits du panier ne sont plus disponibles." });
    }

    const productMap = new Map(products.map((p) => [Number(p.id), p]));
    const [promo] = await sql`
      SELECT id, code, shop_id, discount_type, discount_value, min_amount,
             expires_at, max_uses, used_count
      FROM promo_codes
      WHERE code = ${code} AND active = true
    `;

    if (!promo) return Response.json({ valid: false, error: "Code promo invalide." });
    if (promo.expires_at && new Date(promo.expires_at) < new Date()) {
      return Response.json({ valid: false, error: "Code expiré." });
    }
    if (promo.max_uses && Number(promo.used_count) >= Number(promo.max_uses)) {
      return Response.json({ valid: false, error: "Code épuisé." });
    }

    const shopSubtotal = normalizedItems.reduce((sum, item) => {
      const product = productMap.get(item.productId);
      return product && Number(product.shop_id) === Number(promo.shop_id)
        ? sum + Number(product.price) * item.quantity
        : sum;
    }, 0);

    if (shopSubtotal <= 0) {
      return Response.json({ valid: false, error: "Ce code n'est pas valable pour les produits de ce panier." });
    }
    if (promo.min_amount && shopSubtotal < Number(promo.min_amount)) {
      return Response.json({
        valid: false,
        error: `Montant minimum requis : ${Number(promo.min_amount).toLocaleString("fr-FR")} FCFA`,
      });
    }

    const discountValue = Number(promo.discount_value);
    if (
      !Number.isFinite(discountValue) ||
      discountValue <= 0 ||
      (promo.discount_type === "percent" && discountValue > 90)
    ) {
      return Response.json({ valid: false, error: "Ce code promo n'est pas correctement configuré." });
    }

    const discount = promo.discount_type === "percent"
      ? Math.min(shopSubtotal, Math.round(shopSubtotal * discountValue / 100))
      : promo.discount_type === "fixed"
        ? Math.min(discountValue, shopSubtotal)
        : null;

    if (discount === null) {
      return Response.json({ valid: false, error: "Type de réduction non pris en charge." });
    }

    return Response.json({
      valid: true,
      promo_id: promo.id,
      promo_code: promo.code,
      discount,
      per_shop: { [promo.shop_id]: discount },
      label: promo.discount_type === "percent"
        ? `-${discountValue}%`
        : `-${discountValue.toLocaleString("fr-FR")} FCFA`,
    });
  } catch (err) {
    console.error("[promos/validate]", err?.message || err);
    return Response.json({ valid: false, error: "Impossible de vérifier ce code pour le moment." }, { status: 500 });
  }
}
