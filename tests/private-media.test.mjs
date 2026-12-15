import test from "node:test";
import assert from "node:assert/strict";
import {
  isPrivateMediaEnabled,
  isIdentityDocumentType,
  isSellerLegalType,
  isSellerActivityStatus,
  normalizeOptionalText,
} from "../lib/private-media.mjs";

test("les médias privés restent désactivés sans indicateur explicite et jeton privé", () => {
  assert.equal(isPrivateMediaEnabled({ BLOB_READ_WRITE_TOKEN: "token" }), false);
  assert.equal(isPrivateMediaEnabled({ KIMOXA_PRIVATE_MEDIA_ENABLED: "1" }), false);
  assert.equal(isPrivateMediaEnabled({
    KIMOXA_PRIVATE_MEDIA_ENABLED: "true",
    BLOB_READ_WRITE_TOKEN: "token",
  }), false);
  assert.equal(isPrivateMediaEnabled({
    KIMOXA_PRIVATE_MEDIA_ENABLED: "1",
    BLOB_READ_WRITE_TOKEN: "token",
  }), true);
});

test("les types de pièces d'identité acceptés sont limités à la liste prévue", () => {
  assert.equal(isIdentityDocumentType("cni"), true);
  assert.equal(isIdentityDocumentType("passeport"), true);
  assert.equal(isIdentityDocumentType("permis"), true);
  assert.equal(isIdentityDocumentType("rccm"), false);
  assert.equal(isIdentityDocumentType(""), false);
});

test("la qualification du vendeur distingue forme juridique et activité", () => {
  assert.equal(isSellerLegalType("individual"), true);
  assert.equal(isSellerLegalType("company"), true);
  assert.equal(isSellerLegalType("independent"), false);
  assert.equal(isSellerActivityStatus("professional"), true);
  assert.equal(isSellerActivityStatus("non_professional"), true);
  assert.equal(isSellerActivityStatus("employee"), false);
});

test("les champs facultatifs sont normalisés et bornés", () => {
  assert.equal(normalizeOptionalText("  Entreprise A  "), "Entreprise A");
  assert.equal(normalizeOptionalText("   "), null);
  assert.equal(normalizeOptionalText(42), null);
  assert.equal(normalizeOptionalText("x".repeat(200), 12), "x".repeat(12));
});


import { readFileSync } from "node:fs";

test("les nouveaux uploads de conversation utilisent un magasin privé et un verrou d'activation", () => {
  const route = readFileSync(new URL("../app/api/conversations/[id]/upload/route.js", import.meta.url), "utf8");
  assert.match(route, /isPrivateMediaEnabled\(\)/);
  assert.match(route, /access: "private"/);
  assert.match(route, /image_path/);
  assert.doesNotMatch(route, /access: "public"/);
});

test("les nouveaux justificatifs vendeurs ne passent plus par une Data URL", () => {
  const route = readFileSync(new URL("../app/api/vendor/shop/identity-document/route.js", import.meta.url), "utf8");
  const shopApi = readFileSync(new URL("../app/api/vendor/shop/route.js", import.meta.url), "utf8");
  assert.match(route, /isPrivateMediaEnabled\(\)/);
  assert.match(route, /access: "private"/);
  assert.match(route, /id_document_path/);
  assert.match(route, /id_document_url = NULL/);
  assert.doesNotMatch(route, /access: "public"/);
  assert.match(shopApi, /has_identity_document/);
  assert.doesNotMatch(shopApi, /SELECT \* FROM shops/);
});

test("les justificatifs ne sont servis qu'après vérification du rôle administrateur", () => {
  const route = readFileSync(new URL("../app/api/admin/shops/[id]/identity-document/route.js", import.meta.url), "utf8");
  assert.match(route, /adminGuard\(request\)/);
  assert.match(route, /get\(shop\.id_document_path, \{ access: "private"/);
  assert.match(route, /Cache-Control/);
  assert.match(route, /private, no-store/);
});

test("les pièces privées de conversation sont réservées aux participants", () => {
  const route = readFileSync(new URL("../app/api/conversations/[id]/attachments/[messageId]/route.js", import.meta.url), "utf8");
  assert.match(route, /getConversationAccess\(conversationId, userId\)/);
  assert.match(route, /conversation_id = \$\{conversationId\}/);
  assert.match(route, /get\(message\.image_path, \{ access: "private"/);
  assert.match(route, /private, no-store/);
});

test("les API de messages n'acceptent plus de nouvelle URL d'image publique", () => {
  const route = readFileSync(new URL("../app/api/conversations/[id]/messages/route.js", import.meta.url), "utf8");
  assert.match(route, /hasOwnProperty\.call\(payload, "imageUrl"\)/);
  assert.match(route, /dépôt privé de la conversation/);
});

test("la migration 050 est additive et prévoit les nouveaux champs", () => {
  const migration = readFileSync(new URL("../migrations/050_private_media_vendor_profile.sql", import.meta.url), "utf8");
  assert.match(migration, /ADD COLUMN IF NOT EXISTS id_document_path/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS seller_legal_type/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS seller_activity_status/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS image_path/);
});


test("l'inscription vendeur distingue le titulaire, l'activité et les activités réglementées", () => {
  const registerPage = readFileSync(new URL("../app/register/page.js", import.meta.url), "utf8");
  const registerRoute = readFileSync(new URL("../app/api/auth/register/route.js", import.meta.url), "utf8");

  assert.match(registerPage, /sellerLegalType/);
  assert.match(registerPage, /sellerActivityStatus/);
  assert.match(registerPage, /regulatedActivity/);
  assert.match(registerPage, /businessLegalName/);
  assert.match(registerRoute, /isSellerLegalType\(sellerLegalType\)/);
  assert.match(registerRoute, /isSellerActivityStatus\(sellerActivityStatus\)/);
  assert.match(registerRoute, /seller_profile_declared_at/);
  assert.match(registerRoute, /regulated_activity/);
});

test("le parcours vendeur n'exige pas de RCCM ou IFU générique à toutes les inscriptions", () => {
  const registerPage = readFileSync(new URL("../app/register/page.js", import.meta.url), "utf8");
  assert.doesNotMatch(registerPage, /RCCM\s*\*/);
  assert.doesNotMatch(registerPage, /IFU\s*\*/);
  assert.match(registerPage, /Des justificatifs complémentaires pourront être demandés/);
  assert.doesNotMatch(registerPage, /Vous n'avez pas à préparer les dossiers des futurs vendeurs/);
});
