export const MAX_FLASH_SLIDES = 2;
export const MAX_PRODUCT_SLIDES = 4;

const BRAND_SLIDE = Object.freeze({
  key: "brand",
  type: "brand",
  eyebrow: "Kimoxa",
  titleLead: "La marketplace des commerçants",
  titleAccent: "du Burkina Faso",
  subtitle: "Des vendeurs vérifiés, près de chez vous.",
  href: "/shop",
  cta: "Découvrir le catalogue",
});

export function getHeroProductId(product) {
  if (
    !product ||
    product.id === null ||
    product.id === undefined ||
    product.id === ""
  ) {
    return null;
  }

  const id = Number(product.id);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
}

export function isUsableHeroProduct(product) {
  const id = getHeroProductId(product);
  const image = Array.isArray(product && product.images) ? product.images[0] : null;
  const stock = Number(product && product.stock_quantity);

  return Boolean(
    id &&
      typeof product.name === "string" &&
      product.name.trim() &&
      typeof image === "string" &&
      image.trim() &&
      Number.isFinite(stock) &&
      stock > 0
  );
}

export function buildHeroSlides(flashSales, newArrivals) {
  const seen = new Set();

  function take(list, max, kind) {
    if (!Array.isArray(list) || max <= 0) return [];

    const selected = [];

    for (const product of list) {
      if (selected.length >= max) break;

      const id = getHeroProductId(product);
      if (!id || !isUsableHeroProduct(product) || seen.has(id)) continue;

      seen.add(id);
      selected.push({
        key: kind + "-" + id,
        type: "product",
        kind,
        product,
        productId: id,
        href: "/shop/" + id,
      });
    }

    return selected;
  }

  const flash = take(flashSales, MAX_FLASH_SLIDES, "flash");
  const fresh = take(
    newArrivals,
    Math.max(0, MAX_PRODUCT_SLIDES - flash.length),
    "new"
  );

  // Une slide de marque + quatre produits au maximum.
  return [BRAND_SLIDE, ...flash, ...fresh];
}

export function formatHeroFcfa(value) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return null;
  }

  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;

  return amount.toLocaleString("fr-FR") + " FCFA";
}

export function formatHeroEndDate(value) {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Ouagadougou",
  }).formatToParts(date);

  const day = parts.find((part) => part.type === "day");
  const month = parts.find((part) => part.type === "month");

  return day && month ? day.value + " " + month.value : null;
}

export function clampHeroIndex(index, count) {
  const safeCount = Number.isSafeInteger(count) && count > 0 ? count : 1;
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0;
  return Math.min(Math.max(0, safeIndex), safeCount - 1);
}
