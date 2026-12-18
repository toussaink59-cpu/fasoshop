import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const globals = strip(fs.readFileSync("app/globals.css", "utf8"));
const tokens = strip(fs.readFileSync("app/tokens.css", "utf8"));

test("globals.css ne garde qu'un bloc :root (--font-mono, dépend de next/font)", () => {
  const roots = [...globals.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(roots.length, 1);
  assert.deepEqual([...roots[0].matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]), ["--font-mono"]);
});

test("les couleurs de marque ne sont plus écrites en dur hors tokens.css", () => {
  const brand = ["#d4af37", "#0d1220", "#e8590c", "#cf4d08", "#b84407", "#f7f5f2", "#3f6b3f", "#9e2b3e", "#2b587e", "#c08a1e"];
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith(".css") && !p.endsWith("tokens.css") && !p.includes("invoice")) files.push(p);
    }
  })("app");
  for (const f of files) {
    const css = strip(fs.readFileSync(f, "utf8")).toLowerCase();
    for (const h of brand) assert.ok(!new RegExp(h + "(?![0-9a-f])").test(css), `${f} contient ${h}`);
  }
});

test("tokens.css définit les valeurs de marque", () => {
  for (const [name, value] of [["--gold", "#d4af37"], ["--surface-dark", "#0d1220"], ["--cta", "#e8590c"], ["--surface", "#f7f5f2"]]) {
    assert.match(tokens, new RegExp(name + "\\s*:\\s*" + value, "i"));
  }
});

test("cliquet : le nombre de !important de globals.css ne peut que baisser", () => {
  const count = (strip(fs.readFileSync("app/globals.css", "utf8")).match(/!important/g) || []).length;
  assert.ok(count <= 546, `${count} !important (plafond 546) : ne pas en ajouter, corriger la règle d'origine`);
});
