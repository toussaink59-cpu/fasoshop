import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("Sentry ignore les scripts d'extensions de navigateur (inpage.js)", () => {
  const src = read("instrumentation-client.js");
  assert.match(src, /denyUrls:/);
  assert.match(src, /inpage\\\.js/);
  assert.match(src, /return null;/);
});

test("Sentry ne reçoit qu'un identifiant utilisateur opaque", () => {
  const header = read("app/components/SiteHeader.js");
  assert.match(header, /Sentry\.setUser\(user\?\.id \? \{ id: String\(user\.id\) \} : null\)/);
  assert.doesNotMatch(header, /setUser\(\{[^}]*(email|name)/);
});

test("les données personnelles restent retirées des événements", () => {
  const src = read("instrumentation-client.js");
  assert.match(src, /delete event\.user\.email/);
  assert.match(src, /sendDefaultPii: false/);
});
