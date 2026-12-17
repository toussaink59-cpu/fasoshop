"use client";

import Link from "next/link";
import KimoxaLogo from "@/app/components/KimoxaLogo";

const sections = [
  ["1. Responsable du traitement", "Le nom légal complet, la forme juridique, l'adresse du responsable de traitement et, le cas échéant, les coordonnées du délégué ou point de contact chargé des données doivent être complétés par l'exploitant de Kimoxa avant publication."],
  ["2. Données traitées", "Selon l'utilisation du service, Kimoxa peut traiter les données d'identification et de contact, les informations de compte, les données de boutique et de vérification, les commandes, les conversations, les notifications, les informations de paiement transmises par le prestataire, ainsi que les données techniques et de sécurité."],
  ["3. Finalités", "Les données sont utilisées pour créer et sécuriser les comptes, afficher les boutiques et produits, traiter les commandes, coordonner les paiements avec le prestataire, gérer les livraisons organisées par les vendeurs, traiter les réclamations, prévenir la fraude, assurer le support et respecter les obligations légales."],
  ["4. Destinataires", "Les données strictement nécessaires peuvent être communiquées au vendeur concerné, au prestataire de paiement, aux fournisseurs techniques, aux personnes habilitées de Kimoxa et aux autorités compétentes lorsque la loi l'exige. Kimoxa ne doit pas vendre les données personnelles à des tiers."],
  ["5. Conservation et sécurité", "Les données sont conservées pendant la durée nécessaire aux finalités annoncées, à la gestion des commandes, aux obligations comptables et légales et à la défense des droits. Des mesures techniques et organisationnelles doivent protéger les données contre l'accès non autorisé, la perte, l'altération et la divulgation."],
  ["6. Droits des personnes", "Sous réserve des conditions et limites prévues par la loi burkinabè relative à la protection des données à caractère personnel, les personnes peuvent demander l'accès, la rectification et l'exercice des autres droits applicables en contactant contact@kimoxa.com. Les modalités de saisine de l'autorité compétente doivent être précisées par le responsable de traitement."],
  ["7. Cookies et traceurs", "Les cookies strictement nécessaires au fonctionnement et à la sécurité du compte peuvent être utilisés. Tout traceur non essentiel doit être présenté et soumis au mécanisme de consentement requis avant son activation."],
  ["8. Modifications", "La présente politique peut être mise à jour. La version et la date sont indiquées en tête du document. Lorsqu'une modification exige un nouveau consentement, Kimoxa sollicite une nouvelle acceptation et conserve la preuve correspondante."],
];

export default function PrivacyPolicyPage() {
  return (
    <div className="shell">
      <div className="topbar"><div className="brand"><KimoxaLogo light size={20} /></div><div className="topbar-actions"><Link href="/" style={{ color: "var(--sand-50)", fontSize: "0.85rem" }}>← Accueil</Link></div></div>
      <div className="woven-strip" />
      <div className="content" style={{ maxWidth: 760, margin: "0 auto", paddingBottom: 90 }}>
        <h1 style={{ fontSize: "1.5rem", marginTop: 24 }}>Politique de confidentialité</h1>
        <p style={{ color: "var(--ink-400)", fontSize: "0.82rem" }}>Version de travail 0.2 · 10 décembre 2026</p>
        <div style={{ padding: 12, border: "1px solid #d97706", borderRadius: 8, background: "#fffbeb", color: "#92400e", fontSize: "0.85rem", margin: "16px 0" }}>
          Brouillon de travail : le responsable légal, les durées de conservation, les destinataires, les transferts éventuels et les formalités applicables doivent être validés par le responsable de traitement et un juriste avant publication.
        </div>
        <div style={{ fontSize: "0.92rem", lineHeight: 1.75, color: "var(--ink-600, #444)" }}>
          {sections.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
        </div>
      </div>
    </div>
  );
}
