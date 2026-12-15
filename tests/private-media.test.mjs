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
