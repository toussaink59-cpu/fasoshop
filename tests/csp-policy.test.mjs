import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cfg = readFileSync(new URL("../next.config.js", import.meta.url), "utf8");
const directive = (name) => cfg.match(new RegExp(`"${name} ([^"]*)"`))?.[1] || "";

test("img-src n'autorise plus tout https:", () => {
  const v = directive("img-src");
  assert.ok(v.includes("https://*.public.blob.vercel-storage.com"));
  assert.doesNotMatch(v, /(^|\s)https:(\s|$)/);
});

test("connect-src liste uniquement les services utilisés", () => {
  const v = directive("connect-src");
  assert.doesNotMatch(v, /(^|\s)https:(\s|$)/);
  for (const h of ["https://plausible.io", "https://nominatim.openstreetmap.org", "https://*.ingest.sentry.io"]) {
    assert.ok(v.includes(h), `${h} manquant`);
  }
});

test("Google Fonts n'est plus autorisé (polices auto-hébergées)", () => {
  assert.doesNotMatch(cfg, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
});

test("les protections de base restent en place", () => {
  for (const d of ["object-src 'none'", "frame-ancestors 'none'", "frame-src 'none'", "base-uri 'self'", "form-action 'self'"]) {
    assert.ok(cfg.includes(d), `${d} manquant`);
  }
});
