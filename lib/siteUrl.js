// lib/siteUrl.js
// URL publique du site, utilisée dans les e-mails et les liens absolus.
// Une SEULE source : NEXT_PUBLIC_SITE_URL (documentée dans .env.local.example).
// NEXT_PUBLIC_APP_URL reste lu en repli pour ne pas casser un déploiement
// qui l'aurait déjà défini.
export function getSiteUrl() {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://kimoxa.com";
  return raw.replace(/\/+$/, "");
}
