import test from "node:test";
import assert from "node:assert/strict";
import { isEmailVerificationSatisfied, isPreviewTestAccountAllowed } from "../lib/preview-test-account-access.mjs";
const branchId = "br-kimoxa-preview-test";
const email = "buyer-test@kimoxa.test";
const previewEnv = {
  VERCEL_ENV: "preview",
  KIMOXA_PREVIEW_TEST_ACCOUNTS_ENABLED: "1",
  KIMOXA_PREVIEW_TEST_BRANCH_ID: branchId,
  KIMOXA_PREVIEW_TEST_ACCOUNT_EMAILS: email,
};
test("autorise uniquement l'adresse listée sur la branche Neon Preview attendue", () => {
  assert.equal(isPreviewTestAccountAllowed(email, branchId, previewEnv), true);
  assert.equal(isPreviewTestAccountAllowed(email.toUpperCase(), branchId, previewEnv), true);
  assert.equal(isPreviewTestAccountAllowed("autre@kimoxa.test", branchId, previewEnv), false);
  assert.equal(isPreviewTestAccountAllowed(email, "br-production", previewEnv), false);
});
test("refuse par défaut si l'activation, la liste ou l'identifiant de branche manque", () => {
  assert.equal(isPreviewTestAccountAllowed(email, branchId, {}), false);
  assert.equal(isPreviewTestAccountAllowed(email, branchId, { ...previewEnv, KIMOXA_PREVIEW_TEST_ACCOUNTS_ENABLED: "0" }), false);
  assert.equal(isPreviewTestAccountAllowed(email, branchId, { ...previewEnv, KIMOXA_PREVIEW_TEST_ACCOUNT_EMAILS: "" }), false);
  assert.equal(isPreviewTestAccountAllowed(email, branchId, { ...previewEnv, KIMOXA_PREVIEW_TEST_BRANCH_ID: "" }), false);
});
test("ne contourne jamais la vérification en production, même si la liste est configurée", () => {
  assert.equal(isPreviewTestAccountAllowed(email, branchId, { ...previewEnv, VERCEL_ENV: "production" }), false);
});
test("une adresse déjà vérifiée reste valide sans configuration de Preview", () => {
  assert.equal(isEmailVerificationSatisfied({ email_verified_at: new Date() }, {}), true);
});
test("un compte non vérifié n'est accepté que si toute la configuration autorisée correspond", () => {
  assert.equal(isEmailVerificationSatisfied({ email, email_verified_at: null, database_branch_id: branchId }, previewEnv), true);
  assert.equal(isEmailVerificationSatisfied({ email: "other@kimoxa.test", email_verified_at: null, database_branch_id: branchId }, previewEnv), false);
});
