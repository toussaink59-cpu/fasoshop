// lib/siteUrl.js
// URL publique du site, utilisée dans les e-mails, le SEO et les liens absolus.
//
// Source principale : NEXT_PUBLIC_SITE_URL (documentée dans .env.local.example),
// à renseigner dans Vercel dès que le nom de domaine est acheté.
// NEXT_PUBLIC_APP_URL reste lu en repli pour ne pas casser un déploiement
// qui l'aurait déjà défini.
//
// Tant qu'aucun domaine n'est configuré, on retombe sur l'adresse Vercel du
// déploiement (jamais sur un domaine que Kimoxa ne possède pas encore).
export function getSiteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  const vercelHost =
    process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
      : process.env.VERCEL_URL;
  const raw = explicit || (vercelHost ? `https://${vercelHost}` : "http://localhost:3000");
  return raw.replace(/\/+$/, "");
}

// Interrupteur de lancement : le site n'est ouvert aux moteurs de recherche
// que lorsque NEXT_PUBLIC_SITE_URL est défini (vrai domaine) et que le
// déploiement n'est pas une Preview. Évite d'indexer une adresse *.vercel.app
// provisoire, puis de devoir la remplacer par le vrai domaine.
export function isSiteIndexable() {
  if (process.env.VERCEL_ENV === "preview") return false;
  return Boolean(process.env.NEXT_PUBLIC_SITE_URL);
}
