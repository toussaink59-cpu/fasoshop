import test from "node:test";
import assert from "node:assert/strict";
import {
  hashRateLimitKey,
  isPostgresPreviewRateLimitEnabled,
} from "../lib/rate-limit-policy.mjs";

test("PostgreSQL est activé sur Vercel Preview avec opt-in, même si NODE_ENV vaut production", () => {
  assert.equal(
    isPostgresPreviewRateLimitEnabled({
      RATE_LIMIT_STORAGE: "postgres",
      VERCEL_ENV: "preview",
      NODE_ENV: "production",
    }),
    true
  );
});

test("PostgreSQL reste désactivé sur Vercel Production, même avec opt-in", () => {
  assert.equal(
    isPostgresPreviewRateLimitEnabled({
      RATE_LIMIT_STORAGE: "postgres",
      VERCEL_ENV: "production",
      NODE_ENV: "production",
    }),
    false
  );
});

test("PostgreSQL n'est pas activé sans opt-in explicite", () => {
  assert.equal(
    isPostgresPreviewRateLimitEnabled({
      VERCEL_ENV: "preview",
      NODE_ENV: "production",
    }),
    false
  );
});

test("PostgreSQL peut être activé en développement local non-production", () => {
  assert.equal(
    isPostgresPreviewRateLimitEnabled({
      RATE_LIMIT_STORAGE: "postgres",
      NODE_ENV: "development",
    }),
    true
  );
});

test("PostgreSQL est refusé en local lorsque NODE_ENV vaut production", () => {
  assert.equal(
    isPostgresPreviewRateLimitEnabled({
      RATE_LIMIT_STORAGE: "postgres",
      NODE_ENV: "production",
    }),
    false
  );
});

test("les environnements Vercel inconnus sont refusés", () => {
  assert.equal(
    isPostgresPreviewRateLimitEnabled({
      RATE_LIMIT_STORAGE: "postgres",
      VERCEL_ENV: "staging",
      NODE_ENV: "development",
    }),
    false
  );
});

test("la clé rate-limit est réduite à une empreinte SHA-256 hexadécimale stable", () => {
  const first = hashRateLimitKey("login:user@example.test");
  const second = hashRateLimitKey("login:user@example.test");
  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, "login:user@example.test");
});

test("hashRateLimitKey refuse les clés non textuelles", () => {
  assert.throws(() => hashRateLimitKey(null), TypeError);
});
