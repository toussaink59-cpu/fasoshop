"use client";

import Link from "next/link";
import KimoxaLogo from "@/app/components/KimoxaLogo";

const terms = [
  ["1. Objet et statut du vendeur", "Ces conditions décrivent les règles financières applicables aux boutiques utilisant Kimoxa. Elles complètent les CGU et les CGV. Le vendeur exploite son activité de manière indépendante et demeure responsable de ses produits, de leurs descriptions, de leur conformité, de leur disponibilité et de la bonne exécution des commandes qui lui sont attribuées. Kimoxa conserve les obligations qui lui incombent en tant qu'exploitant de la marketplace et pour les services qu'il fournit."],
  ["2. Vérification du vendeur et informations financières", "Le vendeur fournit des informations exactes sur son identité, sa boutique, la nature de son activité et ses coordonnées de reversement. Kimoxa peut demander des justificatifs adaptés au statut déclaré, à l'activité et aux exigences légales applicables. Les documents de vérification sont destinés à un usage interne limité. Le numéro Mobile Money et les informations de paiement du vendeur sont utilisés pour la gestion des demandes de reversement et ne remplacent pas les justificatifs professionnels éventuellement requis."],
  ["3. Commission de plateforme", "Le taux actuellement configuré dans l'application est de 8 % du sous-total des produits vendus, hors frais de livraison. La commission est calculée sur les montants reconnus conformément aux règles financières du système, après confirmation du paiement pour les ventes Mobile Money. Toute modification du taux doit être communiquée au vendeur et faire l'objet de l'information et de l'acceptation contractuelles requises avant son application."],
  ["4. Livraison et retrait", "Le vendeur organise lui-même la livraison à domicile lorsqu'il propose cette option, indique les zones et conditions desservies et fixe les frais présentés à l'acheteur avant la commande. Dans le paramétrage actuel, les frais de livraison attribués au vendeur ne sont pas inclus dans l'assiette de commission de 8 %. Le retrait en boutique est gratuit lorsqu'il est proposé et ne génère pas de frais de livraison."],
  ["5. Confirmation des ventes et calcul du solde", "Une vente Mobile Money n'est intégrée aux revenus reconnus qu'après confirmation du paiement par le prestataire. Une commande créée, une transaction initiée ou une tentative dont le statut reste indéterminé ne constitue pas un revenu confirmé. Les montants reconnus, les commissions, les frais attribués au vendeur, les demandes en cours et les retenues doivent être présentés séparément dans l'espace Revenus."],
  ["6. Disponibilité du solde et période de vérification de 72 heures", "Après déclaration de remise par le vendeur et notification à l'acheteur, une période opérationnelle de 72 heures peut être appliquée avant que le solde correspondant devienne disponible. Un litige, un retour ou une tentative de paiement non résolue peut prolonger la retenue. Cette période ne constitue pas une règle de forclusion pour l'acheteur et ne réduit pas le délai légal de rétractation, les garanties ni les recours pour défaut ou non-conformité."],
  ["7. Demande et exécution des reversements", "La disponibilité du solde ne constitue pas un virement automatique. Le vendeur doit déposer une demande de reversement depuis son espace. Les demandes sont traitées manuellement après vérification de l'éligibilité du solde, de la confirmation du paiement, de la remise, des litiges et des coordonnées de destination. Le traitement effectif doit être consigné avec le montant, la date, l'opérateur et la référence de transaction. Les coordonnées Mobile Money initiales sont protégées ; toute modification peut nécessiter une demande motivée et un contrôle administratif."],
  ["8. Litiges, retours et remboursements", "Un signalement acheteur, une demande de retour ou un litige peut entraîner la suspension de la disponibilité de tout ou partie du solde concerné pendant l'examen. Kimoxa peut demander des éléments au vendeur et à l'acheteur et documenter sa décision. Le blocage du solde ne détermine pas à lui seul les droits légaux de l'acheteur. Aucun remboursement ne doit être considéré comme effectué avant confirmation de l'opération par le moyen de paiement utilisé. Les remboursements et corrections financières doivent être enregistrés séparément."],
  ["9. Exactitude et mise à jour des coordonnées", "Le vendeur est responsable de l'exactitude des coordonnées Mobile Money qu'il communique, ainsi que des informations relatives à son activité, à sa boutique et à ses modalités de livraison. Les modifications des coordonnées de reversement déjà enregistrées peuvent être soumises à un contrôle administratif afin de réduire les risques de détournement. Le vendeur doit signaler rapidement toute perte de contrôle de son numéro ou toute suspicion d'utilisation non autorisée."],
  ["10. Taxes, obligations du vendeur et transparence", "Le vendeur demeure responsable des obligations fiscales, commerciales, sectorielles et professionnelles qui lui sont applicables, selon son statut réel et son activité. Kimoxa ne doit pas être considéré comme dispensé de ses propres obligations légales en matière d'information, de plateforme, de paiement, de données personnelles ou de relation avec les consommateurs. Les commissions et autres frais éventuels doivent être clairement communiqués avant leur application."],
  ["11. Réclamations et droit applicable", "Le vendeur peut contacter le support Kimoxa pour toute question relative au calcul de ses revenus, à une commission, à une retenue ou à un reversement. Les demandes doivent être examinées sur la base de l'historique des commandes et des transactions. Ces conditions sont préparées au regard du droit burkinabè et restent soumises à la vérification d'un juriste compétent et à l'examen des contrats conclus avec les prestataires de paiement."],
];

export default function SellerFinancialTermsPage() {
  return (
    <div className="shell">
      <div className="topbar"><div className="brand"><KimoxaLogo light size={20} /></div><div className="topbar-actions"><Link href="/" style={{ color: "var(--sand-50)", fontSize: "0.85rem" }}>← Accueil</Link></div></div>
      <div className="woven-strip" />
      <div className="content" style={{ maxWidth: 760, margin: "0 auto", paddingBottom: 90 }}>
        <h1 style={{ fontSize: "1.5rem", marginTop: 24 }}>Conditions financières vendeur</h1>
        <p style={{ color: "var(--ink-400)", fontSize: "0.82rem" }}>Révision de travail 0.3 · 15 décembre 2026 · Non publiée</p>
        <div style={{ padding: 12, border: "1px solid #d97706", borderRadius: 8, background: "#fffbeb", color: "#92400e", fontSize: "0.85rem", margin: "16px 0" }}>
          Document de travail non contractuel. Le taux, le traitement comptable des fonds, les modalités de reversement, le contrat marchand et le statut juridique des opérations doivent être validés avant publication. La version d'acceptation enregistrée dans le système reste la version 0.2 ; cette révision 0.3 n'est pas encore soumise aux vendeurs.
        </div>
        <p>Documents associés : <Link href="/cgu">CGU</Link>, <Link href="/cgv">CGV</Link> et <Link href="/politique-confidentialite">politique de confidentialité</Link>.</p>
        <div style={{ fontSize: "0.92rem", lineHeight: 1.75, color: "var(--ink-600, #444)" }}>
          {terms.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
        </div>
      </div>
    </div>
  );
}
