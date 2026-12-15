"use client";

import Link from "next/link";
import KimoxaLogo from "@/app/components/KimoxaLogo";

const sections = [
  ["1. Parties et objet", "La commande est conclue entre l'acheteur et le vendeur identifié sur la fiche de la boutique et dans le récapitulatif de commande. Kimoxa fournit la marketplace et les services numériques de mise en relation et de suivi. Cette répartition n'exclut aucune obligation légale pouvant incomber à Kimoxa ou au vendeur."],
  ["2. Informations avant commande", "Avant de confirmer, l'acheteur doit pouvoir consulter les caractéristiques essentielles du produit, le prix total, les frais éventuels de livraison, le mode de réception, les modalités de paiement, les conditions de rétractation, les garanties et les moyens de réclamation. Le récapitulatif affiché avant paiement fait foi pour les informations de la commande."],
  ["3. Prix, livraison et retrait", "Les prix sont affichés en FCFA (XOF). Le vendeur fixe le montant de la livraison à domicile et l'acheteur le voit avant de confirmer la commande. La livraison à domicile est organisée par le vendeur ; Kimoxa ne fournit pas de service de livraison au lancement. Le retrait à la boutique est toujours gratuit et aucune ligne de frais de livraison n'est portée sur la facture en cas de retrait."],
  ["4. Paiement", "Le paiement est effectué par les moyens Mobile Money proposés au moment de la commande. La commande est confirmée après notification de succès du prestataire de paiement. Les modalités de disponibilité du solde vendeur et de demande de reversement sont décrites dans les conditions financières vendeur. La disponibilité d'un solde n'est pas un transfert automatique vers un numéro Mobile Money."],
  ["5. Remise et fenêtre commerciale de 72 heures", "Lorsque le vendeur déclare la commande remise, une notification est adressée à l'acheteur. Le délai commercial de 72 heures commence à l'horodatage de cette notification. Si aucun signalement n'est ouvert à l'échéance, le solde vendeur correspondant peut être rendu disponible. Si un signalement est ouvert, la libération reste bloquée pendant son examen. Cette règle de disponibilité du solde n'éteint pas les droits légaux de rétractation, de conformité, de garantie ou de réclamation."],
  ["6. Droit de rétractation", "Sous réserve des exceptions prévues par la loi, le consommateur dispose du délai légal pouvant aller jusqu'à sept jours ouvrables pour exercer son droit de rétractation, à compter de la réception du bien. Le délai et ses modalités doivent être présentés clairement avant la commande. Lorsque les informations obligatoires relatives à la rétractation ne sont pas fournies, la loi peut prévoir une prolongation du délai. Les exceptions légales, notamment pour certains biens personnalisés ou périssables, restent applicables."],
  ["7. Retour, frais et remboursement", "Dans le cadre d'une rétractation ordinaire, le consommateur supporte les frais directs de retour dans les conditions prévues par la loi et doit restituer le bien dans l'état requis. Le remboursement doit intervenir dans le délai légal, qui peut aller jusqu'à trente jours après l'exercice de la rétractation. Lorsque le produit est endommagé à la livraison ou ne correspond pas à la commande ou à sa description, les frais de retour et les remèdes applicables relèvent des règles légales de conformité et de responsabilité du fournisseur. Aucun délai commercial de 72 heures ne supprime ces droits."],
  ["8. Garanties et réclamations", "Les garanties légales et les recours en cas de défaut, de non-conformité ou de dommage restent applicables. L'acheteur peut signaler un problème depuis son espace commande et contacter le vendeur ou le support Kimoxa. Le signalement déclenche un examen administratif et peut bloquer la disponibilité du solde vendeur lorsqu'il est encore retenu."],
  ["9. Annulation et indisponibilité", "Les règles d'annulation avant remise, d'indisponibilité et de remboursement doivent être appliquées conformément aux informations présentées au moment de la commande et aux dispositions impératives du droit burkinabè."],
  ["10. Droit applicable", "Les présentes CGV sont soumises au droit burkinabè, notamment aux dispositions applicables aux transactions électroniques et à la protection des consommateurs. Elles ne limitent aucun droit impératif du consommateur."],
];

export default function CgvPage() {
  return (
    <div className="shell">
      <div className="topbar">
        <div className="brand"><KimoxaLogo light size={20} /></div>
        <div className="topbar-actions"><Link href="/" style={{ color: "var(--sand-50)", fontSize: "0.85rem" }}>← Accueil</Link></div>
      </div>
      <div className="woven-strip" />
      <div className="content" style={{ maxWidth: 760, margin: "0 auto", paddingBottom: 90 }}>
        <h1 style={{ fontSize: "1.5rem", marginTop: 24 }}>Conditions Générales de Vente</h1>
        <p style={{ color: "var(--ink-400)", fontSize: "0.82rem" }}>Version de travail 0.2 · 10 décembre 2026</p>
        <div style={{ padding: 12, border: "1px solid #d97706", borderRadius: 8, background: "#fffbeb", color: "#92400e", fontSize: "0.85rem", margin: "16px 0" }}>
          Brouillon de travail : ce document doit être vérifié et validé par un juriste compétent au Burkina Faso avant toute publication ou utilisation comme contrat.
        </div>
        <p>Voir aussi les <Link href="/cgu">CGU</Link>, les <Link href="/conditions-financieres-vendeur">conditions financières vendeur</Link> et la <Link href="/politique-confidentialite">politique de confidentialité</Link>.</p>
        <div style={{ fontSize: "0.92rem", lineHeight: 1.75, color: "var(--ink-600, #444)" }}>
          {sections.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
        </div>
      </div>
    </div>
  );
}
