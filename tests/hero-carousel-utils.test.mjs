import test from "node:test";
import assert from "node:assert/strict";
import {
  buildHeroSlides,
  clampHeroIndex,
  formatHeroEndDate,
  formatHeroFcfa,
  isUsableHeroProduct,
} from "../app/components/hero-carousel-utils.mjs";

function product(id, overrides = {}) {
  return {
    id,
    name: "Produit " + id,
    price: 12500,
    compare_at_price: null,
    stock_quantity: 3,
    images: ["https://example.test/product-" + id + ".jpg"],
    ...overrides,
  };
}

test("le carrousel ouvre sur la marque, place les ventes flash avant les nouveautés", () => {
  const slides = buildHeroSlides(
    [product(1), product(2), product(3)],
    [product(2), product(4), product(5), product(6)]
  );

  assert.deepEqual(
    slides.map((slide) => slide.key),
    ["brand", "flash-1", "flash-2", "new-4", "new-5"]
  );
  assert.equal(slides[0].type, "brand");
  assert.equal(slides.length, 5);
});

test("les doublons sont supprimés même si l'identifiant change de type", () => {
  const slides = buildHeroSlides(
    [product(12)],
    [product("12"), product(13)]
  );

  assert.deepEqual(
    slides.map((slide) => slide.key),
    ["brand", "flash-12", "new-13"]
  );
});

test("les produits sans identifiant, image, nom ou stock ne sont pas affichés", () => {
  const invalidProducts = [
    product(null),
    product(0),
    product(8, { images: [] }),
    product(9, { images: ["   "] }),
    product(10, { stock_quantity: 0 }),
    product(11, { stock_quantity: "indisponible" }),
    product(12, { name: "   " }),
  ];

  for (const candidate of invalidProducts) {
    assert.equal(isUsableHeroProduct(candidate), false);
  }

  assert.equal(isUsableHeroProduct(product(20)), true);
  assert.equal(buildHeroSlides(invalidProducts, []).length, 1);
});

test("un prix absent ou invalide n'est jamais converti en 0 FCFA", () => {
  assert.equal(formatHeroFcfa(null), null);
  assert.equal(formatHeroFcfa(undefined), null);
  assert.equal(formatHeroFcfa(""), null);
  assert.equal(formatHeroFcfa("   "), null);
  assert.equal(formatHeroFcfa("pas un prix"), null);
  assert.equal(formatHeroFcfa(-1), null);
  assert.equal(formatHeroFcfa(0), "0 FCFA");
  assert.ok(formatHeroFcfa(12500).endsWith(" FCFA"));
});

test("la date de fin est invalide-safe et formatée dans le fuseau du Burkina Faso", () => {
  assert.equal(formatHeroEndDate(null), null);
  assert.equal(formatHeroEndDate("date invalide"), null);
  assert.match(
    formatHeroEndDate("2027-01-01T12:00:00.000Z"),
    /^1 janv/
  );
});

test("l'index reste borné lorsque le nombre de diapositives diminue", () => {
  assert.equal(clampHeroIndex(4, 2), 1);
  assert.equal(clampHeroIndex(0, 1), 0);
  assert.equal(clampHeroIndex(-3, 3), 0);
  assert.equal(clampHeroIndex(Number.NaN, 3), 0);
  assert.equal(clampHeroIndex(5, 0), 0);
});
