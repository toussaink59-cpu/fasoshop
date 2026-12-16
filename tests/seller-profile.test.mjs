import test from "node:test";
import assert from "node:assert/strict";
import { isSellerLegalType, isSellerActivityStatus, normalizeOptionalText } from "../lib/seller-profile.mjs";

test("formes et statuts d'activité acceptés / refusés", () => {
  assert.equal(isSellerLegalType("individual"), true);
  assert.equal(isSellerLegalType("company"), true);
  assert.equal(isSellerLegalType("other"), false);
  assert.equal(isSellerLegalType(undefined), false);
  assert.equal(isSellerActivityStatus("professional"), true);
  assert.equal(isSellerActivityStatus("non_professional"), true);
  assert.equal(isSellerActivityStatus("to_review"), false);
});

test("normalizeOptionalText nettoie, tronque et refuse les non-textes", () => {
  assert.equal(normalizeOptionalText("  Faso  "), "Faso");
  assert.equal(normalizeOptionalText("   "), null);
  assert.equal(normalizeOptionalText(42), null);
  assert.equal(normalizeOptionalText("x".repeat(500), 10).length, 10);
});
