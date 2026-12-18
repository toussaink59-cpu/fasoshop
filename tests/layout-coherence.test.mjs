import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync("app/globals.css", "utf8");

test("en-tête, pied de page et bandeaux collés aux bords du gabarit .shell", () => {
  assert.match(css, /\.shell > \.site-header,[\s\S]*?\.shell > \.site-footer,[\s\S]*?margin-top: 0;\s*margin-bottom: 0;/);
});

test("la réserve de bas de page ne concerne que la navigation mobile", () => {
  assert.match(css, /\.shell \{ padding-bottom: 0; \}\s*@media \(max-width: 767px\)/);
});

test("montants des tableaux de bord toujours en FCFA", () => {
  for (const f of ["app/vendor/dashboard/page.js", "app/admin/dashboard/page.js"]) {
    assert.doesNotMatch(fs.readFileSync(f, "utf8"), /\)\} F<\/(div|span|strong)>/, f);
  }
});
