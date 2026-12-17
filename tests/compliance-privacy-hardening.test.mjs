import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isVendorKycRouteAllowed } from "../lib/vendor-kyc-access.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("les réponses vendeur ne retournent plus les URLs ni data URLs des pièces d'identité", () => {
  const route = read("../app/api/vendor/shop/route.js");
  assert.doesNotMatch(route, /SELECT\s+\*\s+FROM\s+shops/i);
  assert.doesNotMatch(route, /RETURNING\s+\*/i);
  assert.match(route, /has_id_document/);
  assert.doesNotMatch(route, /RETURNING[^;]*\bid_document_url\s*,/is);
});

test("la liste admin masque le numéro de pièce et ne retourne pas le fichier", () => {
  const route = read("../app/api/admin/shops/route.js");
  const ui = read("../app/admin/shops/page.js");
  assert.match(route, /id_document_number_suffix/);
  assert.match(route, /has_id_document/);
  assert.doesNotMatch(ui, /<img[^>]+src=\{s\.id_document_url\}/);
  assert.doesNotMatch(ui, /s\.id_document_number\s*\}/);
  assert.match(ui, /Ouvrir le document privé/);
});

test("les nouveaux justificatifs vendeurs sont stockés dans le Blob privé", () => {
  const route = read("../app/api/vendor/shop/documents/route.js");
  assert.match(route, /access:\s*"private"/);
  assert.match(route, /privateDocumentsStoreId\(\)/);
  assert.match(route, /PRIVATE_DOCUMENTS_PATH_PREFIX/);
  assert.match(route, /storeId/);
  assert.match(route, /storage_path/);
  assert.doesNotMatch(route, /PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN|process\.env\.BLOB_READ_WRITE_TOKEN/);
  assert.match(route, /document_subtype/);
  assert.match(route, /document_reference/);
  assert.doesNotMatch(route, /id_document_url\s*=/);
  assert.doesNotMatch(route, /id_document_number\s*=/);
  assert.match(route, /return NextResponse\.json\(\{ document:/);
  assert.doesNotMatch(route, /return NextResponse\.json\(\{[^}]*url:\s*blob\.url/s);
});

test("les justificatifs professionnels acceptent le PDF privé mais pas les pièces d'identité", () => {
  const validator = read("../lib/safeImage.js");
  const upload = read("../app/api/vendor/shop/documents/route.js");
  const ui = read("../app/components/VendorComplianceProfile.js");
  const migration = read("../migrations/054_shop_verification_private_pdf.sql");
  const prepare = read("../scripts/prepare-e2e-database.mjs");
  const adminFile = read("../app/api/admin/shops/[id]/documents/[documentId]/route.js");

  assert.match(validator, /signature === "%PDF-"/);
  assert.match(upload, /allowPdf: documentType !== "identity"/);
  assert.match(ui, /documentType === "identity" \? "image\/jpeg,image\/png,image\/webp"/);
  assert.match(ui, /application\/pdf/);
  assert.match(migration, /application\/pdf/);
  assert.match(prepare, /054_shop_verification_private_pdf\.sql/);
  assert.match(adminFile, /actualContentType/);
  assert.match(adminFile, /Content-Disposition.*attachment/);
  assert.match(adminFile, /privateDocumentsReadOptions\(pathname\)/);
});

test("les nouvelles images de conversation sont privées et liées au participant", () => {
  const upload = read("../app/api/conversations/[id]/upload/route.js");
  const messages = read("../app/api/conversations/[id]/messages/route.js");
  const attachment = read("../app/api/conversations/[id]/attachments/[messageId]/route.js");
  const thread = read("../lib/queries/conversationThread.js");

  assert.match(upload, /access:\s*"private"/);
  assert.match(upload, /PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN\s*\|\|\s*process\.env\.BLOB_READ_WRITE_TOKEN/);
  assert.match(messages, /imagePath/);
  assert.doesNotMatch(messages, /imageUrl/);
  assert.match(messages, /conversations\/\$\{conversationId\}\/\$\{userId\}\//);
  assert.match(attachment, /getConversationAccess\(conversationId, user\.id\)/);
  assert.match(attachment, /stored\.startsWith\("private:"\)/);
  assert.match(thread, /\/attachments\/\$\{message\.id\}/);
});

test("le checkout exige l'acceptation des CGV et enregistre sa version", () => {
  const cart = read("../app/cart/CartClient.js");
  const orders = read("../app/api/orders/route.js");
  const migration = read("../migrations/051_order_cgv_acceptance.sql");
  const prepare = read("../scripts/prepare-e2e-database.mjs");

  assert.match(cart, /type="checkbox"[\s\S]*required/);
  assert.match(cart, /acceptCgv:\s*cgvAccepted/);
  assert.match(cart, /cgvVersion:\s*LEGAL_DOCUMENT_VERSIONS\.cgv/);
  assert.match(cart, /href="\/cgv"/);
  assert.match(orders, /acceptCgv !== true/);
  assert.match(orders, /cgvVersion !== LEGAL_DOCUMENT_VERSIONS\.cgv/);
  assert.match(orders, /cgv_accepted_version/);
  assert.match(orders, /checkout_checkbox/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS cgv_accepted_version/);
  assert.match(prepare, /051_order_cgv_acceptance\.sql/);
  assert.match(prepare, /cgv_accepted_at/);
});

test("les anciennes pièces historiques restent visibles après un nouveau dépôt", () => {
  const upload = read("../app/api/vendor/shop/documents/route.js");
  const adminList = read("../app/api/admin/shops/[id]/documents/route.js");
  const adminFile = read("../app/api/admin/shops/[id]/documents/[documentId]/route.js");
  const adminUi = read("../app/admin/shops/page.js");
  const vendorShop = read("../app/api/vendor/shop/route.js");

  assert.doesNotMatch(upload, /id_document_url\s*=/);
  assert.doesNotMatch(upload, /id_document_number\s*=/);
  assert.match(upload, /document_subtype/);
  assert.match(upload, /document_reference/);
  assert.match(adminList, /documents\.unshift\(/);
  assert.match(adminList, /id: "legacy"/);
  assert.match(adminFile, /documentId === "legacy"/);
  assert.match(adminUi, /DOC_LABELS\[doc\.identity_type\]/);
  assert.match(adminUi, /doc\.document_reference_suffix/);
  assert.match(vendorShop, /document_reference/);
  const metadataMigration = read("../migrations/053_shop_verification_document_metadata.sql");
  const prepare = read("../scripts/prepare-e2e-database.mjs");
  assert.match(metadataMigration, /ADD COLUMN IF NOT EXISTS document_subtype/);
  assert.match(metadataMigration, /ADD COLUMN IF NOT EXISTS document_reference/);
  assert.match(prepare, /053_shop_verification_document_metadata\.sql/);
});

test("les informations publiques vendeur ne sont visibles qu'après prise de connaissance", () => {
  const profileApi = read("../app/api/vendor/shop/profile/route.js");
  const profileUi = read("../app/components/VendorComplianceProfile.js");
  const shopApi = read("../app/api/shops/delivery/route.js");
  const shopPage = read("../lib/queries/shopPublic.js");
  const adminApi = read("../app/api/admin/shops/[id]/route.js");
  const migration = read("../migrations/052_public_seller_information_acknowledgement.sql");
  const prepare = read("../scripts/prepare-e2e-database.mjs");

  assert.match(profileApi, /publicSellerInformationAcknowledged !== true/);
  assert.match(profileApi, /public_seller_information_acknowledged_at = NOW\(\)/);
  assert.match(profileUi, /vendor-public-information-ack/);
  assert.match(profileUi, /type="checkbox"/);
  assert.match(shopApi, /CASE WHEN s\.public_seller_information_acknowledged THEN u\.full_name END/);
  assert.match(shopPage, /CASE WHEN s\.public_seller_information_acknowledged THEN s\.business_address END/);
  assert.match(adminApi, /public_seller_information_acknowledged/);
  assert.match(adminApi, /activity_nature === "to_review"/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS public_seller_information_acknowledged/);
  assert.match(prepare, /052_public_seller_information_acknowledgement\.sql/);
});

test("les brouillons juridiques 0.3 restent internes et les pages publiques demeurent en 0.2", () => {
  for (const path of [
    "../docs/legal/drafts/CGU-0.3.md",
    "../docs/legal/drafts/CGV-0.3.md",
    "../docs/legal/drafts/Politique-confidentialite-0.3.md",
    "../docs/legal/drafts/Conditions-financieres-vendeur-0.3.md",
    "../docs/legal/drafts/Mentions-legales-0.3.md",
  ]) {
    const draft = read(path);
    assert.match(draft, /BROUILLON INTERNE/);
    assert.match(draft, /0\.3/);
    assert.match(draft, /NON PUBLIÉ/);
  }

  for (const path of [
    "../app/cgu/page.js",
    "../app/cgv/page.js",
    "../app/politique-confidentialite/page.js",
    "../app/conditions-financieres-vendeur/page.js",
  ]) {
    const publicPage = read(path);
    assert.match(publicPage, /Version de travail 0\.2/);
    assert.doesNotMatch(publicPage, /Révision de travail 0\.3/);
  }

  const versions = read("../lib/legal/documents.mjs");
  assert.match(versions, /cgu:\s*"0\.2"/);
  assert.match(versions, /cgv:\s*"0\.2"/);
  assert.match(versions, /privacy_policy:\s*"0\.2"/);
  assert.match(versions, /seller_financial_terms:\s*"0\.2"/);
});

test("la migration 050 est additive et préparée uniquement sur la branche Neon CI", () => {
  const migration = read("../migrations/050_vendor_profiles_private_documents.sql");
  const prepare = read("../scripts/prepare-e2e-database.mjs");
  assert.match(migration, /ADD COLUMN IF NOT EXISTS/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS shop_verification_documents/);
  assert.match(migration, /legacy_review/);
  assert.match(prepare, /br-plain-dawn-ab04q0h1/);
  assert.match(prepare, /050_vendor_profiles_private_documents\.sql/);
});

test("PATCH /api/vendor/shop cible la boutique par paramètre lié ($n), jamais par un nombre inséré", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/api/vendor/shop/route.js", import.meta.url), "utf8");
  assert.match(src, /WHERE id = \$\$\{idx\}/);
  assert.doesNotMatch(src, /WHERE id = \$\{idx\}/);
});

test("l'ouverture d'un justificatif par un admin est journalisée avant d'être servie", () => {
  const src = read("../app/api/admin/shops/[id]/documents/[documentId]/route.js");
  const audit = src.indexOf("verification_document_viewed");
  const served = src.indexOf("legacyDataUrl) {");
  assert.ok(audit > 0 && served > audit, "le journal doit précéder l'envoi du fichier");
});


test("les dépôts privés sont fermés par défaut et seule la valeur exacte true les active", async () => {
  const { privateMediaUploadsEnabled } = await import("../lib/private-media.mjs");
  const previous = process.env.KIMOXA_PRIVATE_MEDIA_ENABLED;
  try {
    delete process.env.KIMOXA_PRIVATE_MEDIA_ENABLED;
    assert.equal(privateMediaUploadsEnabled(), false);
    process.env.KIMOXA_PRIVATE_MEDIA_ENABLED = "false";
    assert.equal(privateMediaUploadsEnabled(), false);
    process.env.KIMOXA_PRIVATE_MEDIA_ENABLED = "TRUE";
    assert.equal(privateMediaUploadsEnabled(), false);
    process.env.KIMOXA_PRIVATE_MEDIA_ENABLED = "true";
    assert.equal(privateMediaUploadsEnabled(), true);
  } finally {
    if (previous === undefined) delete process.env.KIMOXA_PRIVATE_MEDIA_ENABLED;
    else process.env.KIMOXA_PRIVATE_MEDIA_ENABLED = previous;
  }
});

test("les routes de dépôt privé vérifient le garde-fou avant tout envoi Blob", () => {
  const vendorUpload = read("../app/api/vendor/shop/documents/route.js");
  const conversationUpload = read("../app/api/conversations/[id]/upload/route.js");

  const vendorPost = vendorUpload.slice(vendorUpload.indexOf("export async function POST"));
  const conversationPost = conversationUpload.slice(conversationUpload.indexOf("export async function POST"));

  for (const route of [vendorPost, conversationPost]) {
    const guard = route.indexOf("if (!privateMediaUploadsEnabled())");
    const put = route.indexOf("await put(");
    assert.ok(guard >= 0, "chaque POST privé doit vérifier le flag");
    assert.ok(put > guard, "le garde-fou doit précéder le téléversement Blob");
  }
  assert.doesNotMatch(vendorUpload.split("export async function POST")[0], /if\\s*\\(!privateMediaUploadsEnabled\\(\\)\\)/);
});


test("un vendeur non activé accède uniquement aux routes nécessaires à son KYC", () => {
  const proxy = read("../proxy.js");
  assert.ok(proxy.includes("const isKycAllowed = isVendorKycRouteAllowed(pathname, method);"));

  const allowed = [
    ["/api/vendor/shop", "GET"],
    ["/api/vendor/shop", "PATCH"],
    ["/api/vendor/shop/documents", "GET"],
    ["/api/vendor/shop/documents", "POST"],
  ];
  for (const [pathname, method] of allowed) {
    assert.equal(isVendorKycRouteAllowed(pathname, method), true, `${method} ${pathname} doit être autorisée pour le KYC`);
  }

  const denied = [
    ["/api/vendor/shop", "POST"],
    ["/api/vendor/shop/documents", "PATCH"],
    ["/api/vendor/shop/documents", "DELETE"],
    ["/api/vendor/shop/documents/123", "GET"],
    ["/api/vendor/shop/profile", "POST"],
    ["/api/vendor/orders", "GET"],
  ];
  for (const [pathname, method] of denied) {
    assert.equal(isVendorKycRouteAllowed(pathname, method), false, `${method} ${pathname} doit rester bloquée avant activation`);
  }
});
