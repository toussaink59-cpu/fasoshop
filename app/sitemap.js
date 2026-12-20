import sql from "@/lib/db";
import { getSiteUrl } from "@/lib/siteUrl";

// Force dynamic rendering (avoid DB timeout during build)
export const dynamic = 'force-dynamic';

// Pages publiques statiques indexables (hors compte, panier, admin, vendeur).
const STATIC_PAGES = [
  { path: "/a-propos", priority: 0.5 },
  { path: "/comment-ca-marche", priority: 0.5 },
  { path: "/faq", priority: 0.5 },
  { path: "/devenir-vendeur", priority: 0.6 },
  { path: "/conditions-financieres-vendeur", priority: 0.3 },
  { path: "/cgu", priority: 0.2 },
  { path: "/cgv", priority: 0.2 },
  { path: "/confidentialite", priority: 0.2 },
  { path: "/mentions-legales", priority: 0.2 },
];

// Sitemap dynamique : produits + boutiques actifs uniquement.
// Si la base est indisponible, on renvoie quand même les pages statiques
// (plutôt qu'une erreur 500 qui ferait échouer la lecture par Google).
export default async function sitemap() {
  const baseUrl = getSiteUrl();

  const entries = [
    { url: `${baseUrl}/`, changeFrequency: "daily", priority: 1.0 },
    { url: `${baseUrl}/shop`, changeFrequency: "daily", priority: 0.9 },
    ...STATIC_PAGES.map((p) => ({
      url: `${baseUrl}${p.path}`,
      changeFrequency: "monthly",
      priority: p.priority,
    })),
  ];

  try {
    const [products, shops] = await Promise.all([
      sql`SELECT id, updated_at FROM products WHERE status = 'active' AND stock_quantity > 0`,
      sql`SELECT id FROM shops WHERE status = 'active'`,
    ]);

    entries.push(
      ...shops.map((s) => ({
        url: `${baseUrl}/boutique/${s.id}`,
        changeFrequency: "weekly",
        priority: 0.7,
      })),
      ...products.map((p) => ({
        url: `${baseUrl}/shop/${p.id}`,
        lastModified: p.updated_at ? new Date(p.updated_at) : undefined,
        changeFrequency: "weekly",
        priority: 0.6,
      }))
    );
  } catch (error) {
    console.error("[sitemap] Base indisponible, sitemap réduit aux pages statiques:", error?.message || error);
  }

  return entries;
}
