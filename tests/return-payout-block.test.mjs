import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTIVE_RETURN_REQUEST_STATUSES } from "../lib/returns/return-request-rules.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const STATUS_LIST = ACTIVE_RETURN_REQUEST_STATUSES.map((s) => `'${s}'`).join(", ");
const GUARD = new RegExp(`order_return_requests[\\s\\S]{0,260}status IN \\(${STATUS_LIST.replace(/[()]/g, "\\$&")}\\)`);

// Une demande de retour active doit geler le retrait même si le ledger est déjà 'released'.
const ROUTES = {
  "demande de retrait vendeur": "app/api/vendor/payout-requests/route.js",
  "versement admin": "app/api/admin/payouts/[id]/route.js",
  "solde disponible vendeur": "app/api/vendor/revenue/route.js",
  "libération automatique (cron)": "app/api/cron/auto-confirm/route.js",
  "versement automatique": "lib/payout-release.js",
};

for (const [label, path] of Object.entries(ROUTES)) {
  test(`${label} : un retour actif (submitted/under_review/accepted) bloque les fonds`, () => {
    assert.match(read(path), GUARD, `${path} doit exclure les retours actifs`);
  });
}

test("la demande de retrait ne réserve que des écritures sans retour actif", () => {
  const src = read("app/api/vendor/payout-requests/route.js");
  const eligible = src.slice(src.indexOf("eligibleLedgers = await"), src.indexOf("const amount = Math.round"));
  assert.match(eligible, /payout_status = 'released'/);
  assert.match(eligible, GUARD);
});

test("le versement admin vérifie le retour avant tout passage à 'paid'", () => {
  const src = read("app/api/admin/payouts/[id]/route.js");
  const guard = src.indexOf("return_open");
  const paid = src.indexOf("SET payout_status = 'paid'");
  assert.ok(guard > 0 && paid > 0 && guard < paid);
  assert.match(src, /"return_open"\]\.includes/);
});

test("le message de retour sur un solde libéré annonce le gel, pas l'absence d'annulation", () => {
  const src = read("app/api/orders/[id]/return-request/route.js");
  assert.match(src, /payoutStatus === "released"/);
  assert.match(src, /ne peut pas le retirer/);
});

test("les totaux isolent le solde suspendu (retour/litige) du solde retirable", () => {
  const earnings = read("lib/queries/earnings.js");
  assert.match(earnings, /available_amount/);
  assert.match(earnings, /frozen_amount/);
  assert.match(earnings, /requested_amount/);
  const rules = read("lib/dashboard/revenue-rules.mjs");
  assert.match(rules, GUARD);
  assert.match(rules, /dispute_open/);
});

test("l'écran admin des versements n'offre pas de versement sur une vente avec retour actif", () => {
  assert.match(read("app/api/admin/payouts/route.js"), /AS return_blocked/);
  const page = read("app/admin/payouts/page.js");
  assert.match(page, /!p\.return_blocked/);
  assert.match(page, /Versement suspendu/);
});

test("les totaux restent calculables si la migration 039 n'est pas appliquée", () => {
  const src = read("lib/queries/earnings.js");
  assert.match(src, /information_schema\.columns/);
  assert.match(src, /migration 039 absente/);
});

test("l'écran admin traite aussi les litiges comme suspendus et la CI prépare la 039", () => {
  assert.match(read("app/api/admin/payouts/route.js"), /AS dispute_blocked/);
  assert.match(read("app/admin/payouts/page.js"), /p\.dispute_blocked/);
  assert.match(read("scripts/prepare-e2e-database.mjs"), /039_server_authoritative_manual_payouts\.sql/);
});

test("la préparation CI crée payout_requests avant d'exécuter la migration 039", () => {
  const setup = read("scripts/prepare-e2e-database.mjs");
  assert.match(setup, /000_bootstrap_missing_tables\.sql/);
  assert.match(setup, /to_regclass\('public\.payout_requests'\)/);
  const bootstrap = setup.indexOf("await tx.unsafe(bootstrapSql)");
  const payoutMigration = setup.indexOf("// Retraits pilotés par le serveur");
  assert.ok(bootstrap > 0 && payoutMigration > bootstrap);
});
