// @ts-check
// Inscription vendeur : la qualification déclarative (personne physique / entreprise,
// activité professionnelle ou non) est exigée et enregistrée sur la boutique.
import { test, expect } from "@playwright/test";
import postgres from "postgres";
import { getRequiredLegalDocuments } from "../../lib/legal/documents.mjs";

const stamp = Date.now();
let counter = 0;

function payload(extra = {}) {
  const n = counter++;
  return {
    firstName: "Vendeur", lastName: `Qualif${n}`, email: `vendeur-qualif-${stamp}-${n}@example.invalid`,
    password: "Test1234!", confirmPassword: "Test1234!", phone: "+22670000000",
    role: "vendor", dateOfBirth: "1990-01-01", nationalityCode: "BF", countryOfResidenceCode: "BF",
    agreeTerms: true, shopName: `Boutique Qualif ${stamp}-${n}`, city: "Ouagadougou",
    acceptedDocuments: getRequiredLegalDocuments("vendor").map(({ key, version }) => ({ key, version })),
    ...extra,
  };
}

async function withDatabase(callback) {
  const url = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  const db = postgres(url, { max: 1, ssl: "require", connect_timeout: 15 });
  try { return await callback(db); } finally { await db.end(); }
}

test.describe("Inscription vendeur — qualification déclarative", () => {
  test("refusée sans forme ni statut d'activité", async ({ request }) => {
    const r = await request.post("/api/auth/register", { data: payload() });
    expect(r.status()).toBe(400);
  });

  test("une entreprise doit indiquer sa dénomination et son adresse", async ({ request }) => {
    const r = await request.post("/api/auth/register", {
      data: payload({ sellerLegalType: "company", sellerActivityStatus: "professional" }),
    });
    expect(r.status()).toBe(400);
    expect((await r.json()).error).toContain("dénomination");
  });

  test("valeurs hors liste refusées", async ({ request }) => {
    const r = await request.post("/api/auth/register", {
      data: payload({ sellerLegalType: "other", sellerActivityStatus: "professional" }),
    });
    expect(r.status()).toBe(400);
  });

  test("entreprise valide : qualification enregistrée sur la boutique", async ({ request }) => {
    const data = payload({
      sellerLegalType: "company", sellerActivityStatus: "professional",
      businessLegalName: "Faso Commerce SARL", businessAddress: "Secteur 15, Ouagadougou",
      regulatedActivity: false,
    });
    const r = await request.post("/api/auth/register", { data });
    expect(r.status(), await r.text()).toBe(201);
    const [shop] = await withDatabase((db) => db`
      SELECT s.status, s.legal_entity_type, s.activity_nature, s.business_name, s.business_address, s.is_regulated_activity
      FROM shops s JOIN users u ON u.id = s.vendor_id WHERE u.email = ${data.email}`);
    expect(shop).toMatchObject({
      status: "pending", legal_entity_type: "company", activity_nature: "professional",
      business_name: "Faso Commerce SARL", business_address: "Secteur 15, Ouagadougou", is_regulated_activity: false,
    });
  });

  test("personne physique : aucune dénomination d'entreprise conservée", async ({ request }) => {
    const data = payload({
      sellerLegalType: "individual", sellerActivityStatus: "non_professional",
      businessLegalName: "Ne doit pas être gardé", businessAddress: "Ne doit pas être gardée",
    });
    const r = await request.post("/api/auth/register", { data });
    expect(r.status(), await r.text()).toBe(201);
    const [shop] = await withDatabase((db) => db`
      SELECT s.legal_entity_type, s.activity_nature, s.business_name, s.business_address
      FROM shops s JOIN users u ON u.id = s.vendor_id WHERE u.email = ${data.email}`);
    expect(shop).toMatchObject({
      legal_entity_type: "individual", activity_nature: "non_professional", business_name: null, business_address: null,
    });
  });
});
