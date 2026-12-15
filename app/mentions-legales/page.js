"use client";

import Link from "next/link";
import KimoxaLogo from "@/app/components/KimoxaLogo";

export default function LegalPage() {
  return (
    <div className="shell">
      <div className="topbar">
        <div className="brand"><KimoxaLogo light size={20} /></div>
        <div className="topbar-actions">
          <Link href="/" style={{ color: "var(--sand-50)", fontSize: "0.85rem" }}>← Accueil</Link>
        </div>
      </div>
      <div className="woven-strip" />
      <div className="content" style={{ maxWidth: 760, margin: "0 auto", paddingBottom: 90 }}>
        <h1 style={{ fontSize: "1.5rem", marginTop: 24 }}>Mentions légales</h1>
        <p style={{ color: "var(--ink-400)", fontSize: "0.82rem" }}>Révision de travail 0.3 · 15 décembre 2026 · Non publiée</p>
        <div style={{ padding: 12, border: "1px solid #d97706", borderRadius: 8, background: "#fffbeb", color: "#92400e", fontSize: "0.85rem", margin: "16px 0" }}>
          Brouillon interne non contractuel. Les informations entre crochets doivent être complétées à partir des documents officiels de l'exploitant et vérifiées par un juriste burkinabè avant publication. Cette page ne doit pas être considérée comme une identification légale complète de l'éditeur.
        </div>

        <div style={{ fontSize: "0.92rem", lineHeight: 1.75, color: "var(--ink-600, #444)" }}>
          <h2>Éditeur de la plateforme</h2>
          <p>
            <strong>Kimoxa</strong> — marketplace de commerce électronique.<br />
            Dénomination ou nom légal de l'exploitant : [à compléter].<br />
            Forme juridique : [à compléter].<br />
            Adresse géographique de l'exploitant : [à compléter].<br />
            Siège ou établissement : [à confirmer].<br />
            RCCM ou référence d'immatriculation : [à compléter si applicable].<br />
            IFU : [à compléter si applicable].<br />
            Adresse électronique de contact : contact@kimoxa.com.
          </p>

          <h2>Directeur de la publication</h2>
          <p>[Nom et qualité du directeur de publication à confirmer par l'exploitant avant publication.]</p>

          <h2>Hébergement et services techniques</h2>
          <p>
            La plateforme utilise des services techniques tiers, notamment Vercel pour l'hébergement applicatif, Neon pour la base de données PostgreSQL et Vercel Blob pour le stockage de fichiers. Les régions connues, les catégories de données, les lieux de sauvegarde et les transferts sont détaillés dans la <Link href="/politique-confidentialite">politique de confidentialité</Link>. Les contrats et formalités de transfert applicables doivent être vérifiés avant publication de cette page.
          </p>

          <h2>Prestataires de paiement</h2>
          <p>
            Les moyens de paiement proposés sont indiqués au moment de la commande. L'identité juridique du prestataire effectivement utilisé, son rôle, son pays d'établissement et les conditions contractuelles applicables doivent être confirmés à partir du contrat marchand en vigueur. La présence d'un adaptateur technique dans le code ne signifie pas qu'un prestataire est activé ou contractuellement engagé.
          </p>

          <h2>Propriété intellectuelle</h2>
          <p>
            Les marques, logos, éléments graphiques, textes, interfaces et autres éléments propres à Kimoxa sont protégés par les règles applicables de propriété intellectuelle. Toute reproduction, représentation ou réutilisation non autorisée est interdite, sous réserve des droits détenus par les vendeurs et autres contributeurs sur leurs propres contenus.
          </p>

          <h2>Contact et réclamations</h2>
          <p>
            Contact provisoire : contact@kimoxa.com. L'adresse géographique de l'exploitant, les coordonnées officielles du service de réclamation et les informations requises par les textes applicables restent à compléter.
          </p>

          <p>
            Documents associés : <Link href="/cgu">CGU</Link>, <Link href="/cgv">CGV</Link> et <Link href="/politique-confidentialite">politique de confidentialité</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
