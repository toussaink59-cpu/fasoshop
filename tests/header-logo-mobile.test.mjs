import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("le logo du header mobile ne peut plus être écrasé par la recherche", () => {
  const i = css.lastIndexOf("HEADER MOBILE : logo jamais écrasé");
  assert.ok(i > 0, "bloc correctif absent");
  const block = css.slice(i);
  assert.match(block, /\.site-header-logo\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(block, /overflow:\s*visible/);
  assert.match(block, /max-width:\s*479px[\s\S]*kimoxa-wordmark\s*\{\s*display:\s*none/);
});
