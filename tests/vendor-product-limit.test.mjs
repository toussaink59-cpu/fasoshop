import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isProductLimitReached, PRODUCT_LIMIT_WITHOUT_KYC } from "../lib/vendor-product-limit.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("le plafond sans KYC est exactement de dix produits", () => {
  assert.equal(PRODUCT_LIMIT_WITHOUT_KYC, 10);
  for (const state of ["not_started", "pending", "rejected", "legacy_review"]) {
    assert.equal(isProductLimitReached(state, 9), false);
    assert.equal(isProductLimitReached(state, 10), true);
  }
  assert.throws(() => isProductLimitReached("pending", -1), TypeError);
});

test("un KYC approuvé lève le plafond quel que soit le nombre de produits", () => {
  assert.equal(isProductLimitReached("verified", 10), false);
  assert.equal(isProductLimitReached("verified", 1000), false);
});

test("la création produit verrouille la boutique et compte dans la transaction", () => {
  const route = read("../app/api/vendor/stock/route.js");
  assert.match(route, /SELECT id, status, identity_verification_status[\s\S]*?FOR UPDATE/);
  assert.match(route, /SELECT COUNT\(\*\)::int AS count FROM products WHERE shop_id = \$\{shop\.id\}/);
  assert.match(route, /isProductLimitReached\(shop\.identity_verification_status, productCount\)/);
  assert.match(route, /shop\.status !== "active"/);
  assert.doesNotMatch(route, /shopInfo\.status !== ['"]active/);
});

test("l'approbation de boutique n'exige pas de pièce d'identité et ne valide pas le KYC", () => {
  const route = read("../app/api/admin/shops/[id]/route.js");
  assert.doesNotMatch(route, /has_identity_document/);
  assert.doesNotMatch(route, /identity_verification_status\s*=\s*CASE/);
  assert.doesNotMatch(route, /UPDATE shop_verification_documents/);
  assert.match(route, /activity_nature/);
  assert.match(route, /d\.status = 'approved'/);
});

test("le KYC est validé par un examen documentaire admin indépendant", () => {
  const route = read("../app/api/admin/shops/[id]/documents/[documentId]/route.js");
  assert.match(route, /export async function PATCH/);
  assert.match(route, /adminGuard\(request\)/);
  assert.match(route, /sameOrigin\(request\)/);
  assert.match(route, /identity_verification_status = \$\{identityVerificationStatus\}/);
  assert.match(route, /verification_document_approved/);
});

test("modifier le profil professionnel ne réinitialise pas une identité déjà vérifiée", () => {
  const route = read("../app/api/vendor/shop/profile/route.js");
  const update = route.slice(route.indexOf("UPDATE shops"));
  assert.doesNotMatch(update, /identity_verification_status\s*=/);
  assert.doesNotMatch(update, /identity_reviewed_(?:at|by)\s*=/);
});

test("le dépôt de pièces garde séparés le statut boutique et le statut KYC", () => {
  const route = read("../app/api/vendor/shop/documents/route.js");
  const authorization = route.slice(
    route.indexOf('if (documentType === "activity_authorization")'),
    route.indexOf('if (documentType === "identity")'),
  );
  const identity = route.slice(
    route.indexOf('if (documentType === "identity")'),
    route.indexOf("const [doc]"),
  );
  assert.doesNotMatch(authorization, /identity_verification_status/);
  assert.match(authorization, /SET status = 'pending'/);
  assert.doesNotMatch(identity, /\bstatus\s*=\s*'pending'/);
  assert.doesNotMatch(identity, /rejection_reason\s*=/);
  assert.match(identity, /identity_verification_status = 'pending'/);
});

test("les badges publics dérivent du statut KYC, pas de l'approbation boutique", () => {
  for (const path of [
    "../lib/queries/products.js",
    "../lib/queries/homepage.js",
    "../lib/queries/recommendations.js",
    "../lib/queries/shopPublic.js",
    "../lib/queries/productDetail.js",
  ]) {
    const query = read(path);
    assert.match(query, /identity_verification_status = 'verified'/, path);
    assert.doesNotMatch(query, /s\.verified_at IS NOT NULL/, path);
  }
  assert.match(read("../app/components/ProductCard.js"), /p\.shop_verified === true/);
  assert.match(read("../app/boutique/[id]/ShopClient.js"), /shop\.shop_verified === true/);
  assert.match(read("../app/shop/[id]/ProductDetailClient.js"), /product\.shop_verified === true/);
  assert.match(read("../app/components/ProductCard.js"), /#2563eb/);
  assert.match(read("../lib/queries/shops.js"), /CASE WHEN s\.public_seller_information_acknowledged THEN u\.full_name END AS vendor_name/);
});

test("le vendeur voit le plafond de dix et la distinction KYC / approbation", () => {
  const revenueApi = read("../app/api/vendor/revenue/route.js");
  const revenuePage = read("../app/vendor/revenue/page.js");
  const dashboard = read("../app/vendor/dashboard/page.js");
  assert.match(revenueApi, /identity_verification_status/);
  assert.match(revenuePage, /PRODUCT_LIMIT_WITHOUT_KYC/);
  assert.match(revenuePage, /identityVerificationStatus === "verified"/);
  assert.match(revenuePage, /isShopApproved = revenue\.shopStatus === "active"/);
  assert.match(dashboard, /PRODUCT_LIMIT_WITHOUT_KYC/);
  assert.match(dashboard, /identity_verification_status/);
});

test("ventes et reversements restent conditionnés à l'approbation, pas au KYC", () => {
  const orders = read("../app/api/orders/route.js");
  const payouts = read("../app/api/vendor/payout-requests/route.js");
  assert.match(orders, /s\.status !== "active"/);
  assert.doesNotMatch(orders, /identity_verification_status/);
  assert.match(payouts, /shop\.status !== "active"/);
  assert.doesNotMatch(payouts, /identity_verification_status/);
});

test("le profil vendeur reste interdit avant approbation", () => {
  const access = read("../lib/vendor-kyc-access.mjs");
  assert.doesNotMatch(access, /\/api\/vendor\/shop\/profile/);
});


test("les anciens KYC validés automatiquement repassent en revue sans suspendre la boutique", () => {
  const migration = read("../migrations/057_legacy_auto_verified_identity_recheck.sql");
  const prepare = read("../scripts/prepare-e2e-database.mjs");
  assert.match(migration, /identity_verification_status = 'verified'/);
  assert.match(migration, /identity_reviewed_by IS NULL/);
  assert.match(migration, /reviewed_by IS NOT NULL/);
  assert.match(migration, /identity_verification_status = CASE/);
  assert.match(migration, /'legacy_review'/);
  assert.match(migration, /SET status = 'pending'/);
  assert.doesNotMatch(migration, /SET status = 'suspended'/);
  assert.match(prepare, /057_legacy_auto_verified_identity_recheck\.sql/);
});
