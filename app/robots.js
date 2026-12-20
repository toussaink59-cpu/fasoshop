import { getSiteUrl, isSiteIndexable } from "@/lib/siteUrl";

export default function robots() {
  const baseUrl = getSiteUrl();
  // Avant le lancement (pas de domaine) ou en Preview : on bloque l'indexation.
  if (!isSiteIndexable()) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/vendor/", "/admin/", "/api/", "/account/", "/cart"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}