"use client";

import Link from "next/link";
import KimoxaLogo from "@/app/components/KimoxaLogo";

const sections = [
  ["1. Objet et rôle de Kimoxa", "Kimoxa est une marketplace qui met en relation des acheteurs et des vendeurs indépendants. Le vendeur publie ses produits, fixe ses prix et demeure responsable de leur description, de leur disponibilité, de leur conformité et de leur remise à l'acheteur. Kimoxa fournit l'interface de mise en relation et les services numériques associés. La présente description ne limite aucune responsabilité imposée par la loi."],
  ["2. Compte et sécurité", "Chaque utilisateur doit fournir des informations exactes, protéger ses identifiants et signaler tout accès non autorisé. La vente nécessite une boutique et une vérification d'identité selon les contrôles affichés sur la plateforme. Kimoxa peut demander des informations supplémentaires, modérer des contenus ou suspendre un compte conformément à la loi et aux présentes conditions."],
  ["3. Commandes et paiement", "Les commandes disponibles au lancement sont réglées en ligne par les moyens Mobile Money proposés au moment du paiement. Une commande n'est confirmée qu'après confirmation du paiement par le prestataire. Kimoxa ne garantit pas un paiement qui n'a pas été confirmé par le prestataire."],
  ["4. Livraison et retrait", "Kimoxa n'assure pas la livraison. Lorsque l'acheteur choisit la livraison à domicile, celle-ci est organisée par le vendeur, qui fixe et affiche ses frais avant la validation de la commande. L'acheteur peut également choisir le retrait à la boutique, toujours gratuit. Les modalités précises sont affichées avant la commande."],
  ["5. Remise, signalement et disponibilité du solde", "Lorsque le vendeur déclare avoir remis la commande, Kimoxa adresse une notification à l'acheteur. La fenêtre de vérification commerciale de 72 heures commence à l'horodatage de cette notification. En l'absence de signalement ouvert à l'échéance, le solde correspondant peut devenir disponible dans l'espace Revenus du vendeur. Un signalement ouvert bloque cette disponibilité jusqu'à son traitement. Cette fenêtre ne supprime ni ne réduit les droits légaux de rétractation, de conformité, de garantie ou de réclamation de l'acheteur."],
  ["6. Vendeurs et reversements", "La commission de plateforme applicable est indiquée dans les conditions financières vendeur. Les frais de livraison facturés pour une livraison assurée par la boutique sont attribués au vendeur selon les règles affichées. Les reversements sont demandés et traités manuellement selon les conditions applicables ; aucune libération de solde ne signifie qu'un transfert Mobile Money a déjà été effectué."],
  ["7. Produits et comportements interdits", "Les vendeurs doivent respecter les lois applicables et ne peuvent publier de produits contrefaits, illicites, dangereux ou soumis à autorisation sans disposer des autorisations requises. Les utilisateurs ne doivent pas frauder, harceler, détourner les paiements ni publier de contenus trompeurs."],
  ["8. Données personnelles", "Les données personnelles sont traitées conformément à la politique de confidentialité de Kimoxa et au droit applicable au Burkina Faso. Les utilisateurs peuvent exercer leurs droits en contactant le support indiqué dans la politique de confidentialité."],
  ["9. Réclamations et droit applicable", "Les utilisateurs peuvent contacter le support Kimoxa pour signaler un incident. Les présentes conditions sont soumises au droit burkinabè, sans priver le consommateur des règles impératives qui lui sont applicables ni des voies de recours prévues par la loi."],
];

export default function LegalPage() {
  return (
    <div className="shell">
      <div className="topbar">
        <div className="brand"><KimoxaLogo light size={20} /></div>
        <div className="topbar-actions"><Link href="/" style={{ color: "var(--sand-50)", fontSize: "0.85rem" }}>← Accueil</Link></div>
      </div>
      <div className="woven-strip" />
      <div className="content" style={{ maxWidth: 760, margin: "0 auto", paddingBottom: 90 }}>
        <h1 style={{ fontSize: "1.5rem", marginTop: 24 }}>Conditions Générales d'Utilisation</h1>
        <p style={{ color: "var(--ink-400)", fontSize: "0.82rem" }}>Version de travail 0.2 · 10 décembre 2026</p>
        <div style={{ padding: 12, border: "1px solid #d97706", borderRadius: 8, background: "#fffbeb", color: "#92400e", fontSize: "0.85rem", margin: "16px 0" }}>
          Brouillon de travail : ce document doit être vérifié et validé par un juriste compétent au Burkina Faso avant toute publication ou utilisation comme contrat.
        </div>
        <p>Documents complémentaires : <Link href="/cgv">CGV</Link>, <Link href="/conditions-financieres-vendeur">conditions financières vendeur</Link> et <Link href="/politique-confidentialite">politique de confidentialité</Link>.</p>
        <div style={{ fontSize: "0.92rem", lineHeight: 1.75, color: "var(--ink-600, #444)" }}>
          {sections.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
          <h2>10. Contact</h2>
          <p>Support : contact@kimoxa.com. L'identité juridique complète de l'exploitant, son adresse et les coordonnées officielles de réclamation doivent être ajoutées et vérifiées avant publication.</p>
        </div>
      </div>
    </div>
  );
}
