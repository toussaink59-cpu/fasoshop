"use client";

import Link from "next/link";
import KimoxaLogo from "@/app/components/KimoxaLogo";

const terms = [
  ["1. Objet", "Ces conditions décrivent les règles financières applicables aux boutiques utilisant Kimoxa. Elles complètent les CGU et CGV et doivent être lues avec elles."],
  ["2. Commission", "La commission de plateforme actuellement configurée est de 8 % du montant des produits vendus. Elle est calculée sur le sous-total des produits, hors frais de livraison. Toute modification de taux doit être communiquée au vendeur et acceptée selon les règles contractuelles applicables."],
  ["3. Livraison et retrait", "Le vendeur organise lui-même la livraison à domicile et fixe les frais affichés à l'acheteur avant la commande. Les frais de livraison facturés pour une livraison assurée par la boutique sont attribués au vendeur selon le ledger de la commande ; aucune commission de plateforme n'est calculée sur ces frais dans le paramétrage actuel. Le retrait en boutique est toujours gratuit et ne génère aucun frais de livraison."],
  ["4. Paiement et disponibilité du solde", "Les paiements acheteurs sont traités par le prestataire de paiement configuré. Après déclaration de remise par le vendeur, l'acheteur reçoit une notification et une fenêtre de 72 heures commence à l'heure enregistrée de cette notification. En l'absence de signalement ouvert à l'échéance, le solde vendeur peut devenir disponible. Un litige ouvert bloque cette disponibilité jusqu'à décision administrative."],
  ["5. Demande de reversement", "La disponibilité d'un solde n'est pas un transfert automatique. Le vendeur soumet une demande de reversement ; le traitement est manuel et dépend des contrôles de paiement, du statut du compte, des litiges et des procédures administratives. Les coordonnées Mobile Money enregistrées sont verrouillées. Toute modification nécessite une demande motivée et l'approbation de l'administration."],
  ["6. Exactitude des informations", "Le vendeur est responsable de l'exactitude de son numéro Mobile Money, de son opérateur, de sa ville, de ses prix et de ses frais de livraison. Les corrections de la ville ou des coordonnées Mobile Money déjà enregistrées sont soumises à vérification administrative et conservées dans un journal d'audit."],
  ["7. Litiges et remboursements", "Un signalement acheteur peut suspendre la disponibilité du solde. L'administration examine les éléments communiqués et documente sa décision. La présente procédure n'autorise aucun remboursement automatique ni ne réduit les droits légaux de l'acheteur. Tout remboursement effectif doit suivre une procédure de paiement vérifiée et être enregistré séparément."],
];

export default function SellerFinancialTermsPage() {
  return (
    <div className="shell">
      <div className="topbar"><div className="brand"><KimoxaLogo light size={20} /></div><div className="topbar-actions"><Link href="/" style={{ color: "var(--sand-50)", fontSize: "0.85rem" }}>← Accueil</Link></div></div>
      <div className="woven-strip" />
      <div className="content" style={{ maxWidth: 760, margin: "0 auto", paddingBottom: 90 }}>
        <h1 style={{ fontSize: "1.5rem", marginTop: 24 }}>Conditions financières vendeur</h1>
        <p style={{ color: "var(--ink-400)", fontSize: "0.82rem" }}>Version de travail 0.2 · 10 décembre 2026</p>
        <div style={{ padding: 12, border: "1px solid #d97706", borderRadius: 8, background: "#fffbeb", color: "#92400e", fontSize: "0.85rem", margin: "16px 0" }}>
          Brouillon de travail : taux, responsabilités, mécanisme de paiement et statut juridique des fonds à faire valider par un juriste et par le prestataire de paiement avant publication.
        </div>
        <p>Documents associés : <Link href="/cgu">CGU</Link> et <Link href="/cgv">CGV</Link>.</p>
        <div style={{ fontSize: "0.92rem", lineHeight: 1.75, color: "var(--ink-600, #444)" }}>
          {terms.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
        </div>
      </div>
    </div>
  );
}
