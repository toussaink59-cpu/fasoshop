const { withSentryConfig } = require("@sentry/nextjs/config");

const { PHASE_DEVELOPMENT_SERVER } = require("next/constants");

const isDev = process.env.NODE_ENV === "development";
// Vrai uniquement pour `next dev`, quel que soit NODE_ENV. Les E2E lancent
// `next dev` avec NODE_ENV=test : sans cela, la CSP interdit l'eval utilisé par
// le runtime de développement, le bundle client ne s'exécute pas et la page ne
// s'hydrate jamais (les boutons React restent inertes). Jamais vrai en build/start.
let isDevServer = false;

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  outputFileTracingRoot: __dirname,

  images: {
    remotePatterns: [
      // Audit KIMOXA - CAR-1 : le domaine images.unsplash.com a été retiré.
      // Il n'était utilisé que par les photos d'archive de l'ancien hero
      // carrousel, remplacées par les vrais produits des vendeurs. Le
      // laisser ouvert permettrait à des visuels génériques de revenir
      // silencieusement dans l'interface ; Next/Image refuse désormais
      // toute image hors du stockage produit de la plateforme.
      {
        protocol: "https",
        hostname: "*.public.blob.vercel-storage.com",
        pathname: "/**",
      },
    ],
    formats: ["image/avif", "image/webp"],
  },

  // Headers de securite appliques a TOUTES les reponses
  async headers() {
    // === CSP dynamique : unsafe-eval retire en production, Plausible autorise ===
    const scriptSrc = [
      "'self'",
      "'unsafe-inline'", // necessaire pour Next.js inline scripts (hydration)
      // unsafe-eval RETIRE en production (securite) - garde en dev pour HMR
      ...(isDev || isDevServer ? ["'unsafe-eval'"] : []),
      "https://*.sentry-cdn.com",
      "https://*.ingest.sentry.io",
      "https://plausible.io", // Plausible analytics (debloque)
    ];

    const cspDirectives = [
      "default-src 'self'",
      `script-src ${scriptSrc.join(" ")}`,
      "worker-src 'self' blob:",
      // Les polices (next/font) sont auto-hébergées : plus besoin de Google Fonts.
      "style-src 'self' 'unsafe-inline'",
      // Images : site, data/blob, et stockage produit Vercel Blob uniquement
      // (aligné sur images.remotePatterns ci-dessus).
      "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com",
      "font-src 'self' data:",
      // Appels réseau du navigateur : site (dont le tunnel /monitoring), Sentry,
      // Plausible et Nominatim (géolocalisation inverse des adresses).
      "connect-src 'self' https://*.ingest.sentry.io https://*.ingest.de.sentry.io https://plausible.io https://nominatim.openstreetmap.org",
      "manifest-src 'self'",
      "media-src 'self'",
      "object-src 'none'",
      "frame-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      // Production : force HTTPS partout
      ...(isDev ? [] : ["upgrade-insecure-requests"]),
    ];

    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "Content-Security-Policy", value: cspDirectives.join("; ") },
        ],
      },
    ];
  },
};

// Sentry options
const sentryOptions = {
  org: "kimoxa",
  project: "javascript-nextjs",
  silent: true,
  hideSourceMaps: true,
  widenClientFileUpload: true,
  tunnelRoute: isDev ? undefined : "/monitoring",
  sourcemaps: { disable: isDev },
  webpack: { treeshake: { removeDebugLogging: true } },
};

module.exports = (phase) => {
  isDevServer = phase === PHASE_DEVELOPMENT_SERVER;
  return withSentryConfig(nextConfig, sentryOptions);
};
