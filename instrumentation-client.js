// Sentry ACTIF UNIQUEMENT EN PRODUCTION.
// En dev : pas de tunnel /monitoring, pas de latence, console propre.
import * as Sentry from "@sentry/nextjs";

if (process.env.NODE_ENV === "production") {
  Sentry.init({
    dsn: "https://881011a6116d3646dae2d2ee5de63ecb@o4511914518118400.ingest.de.sentry.io/4511914547282000",
    tracesSampleRate: Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE) || 0.2, // 20% par defaut ; cote client, necessite le prefixe NEXT_PUBLIC_ pour etre lisible par le navigateur
    enableLogs: true,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
    sendDefaultPii: false,
    // Bruit hors de notre code : scripts injectés par des extensions de
    // navigateur (portefeuilles crypto « inpage.js », etc.). Leurs erreurs de
    // récursion (« Maximum call stack size exceeded ») ne viennent pas de Kimoxa.
    denyUrls: [
      /inpage\.js/i,
      /^chrome-extension:\/\//i,
      /^moz-extension:\/\//i,
      /^safari(-web)?-extension:\/\//i,
    ],
    beforeSend(event) {
      const frames = (event.exception?.values || []).flatMap((v) => v.stacktrace?.frames || []);
      if (frames.some((f) => /inpage\.js|-extension:\/\//i.test(f.filename || ""))) {
        return null;
      }
      if (event.user) {
        delete event.user.email;
        delete event.user.ip_address;
      }
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
      }
      return event;
    },
    ignoreErrors: [
      "ResizeObserver loop",
      "NetworkError",
      "Failed to fetch",
      "ChunkLoadError",
      "Loading chunk",
      "AbortError",
      "Non-Error promise rejection",
    ],
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;