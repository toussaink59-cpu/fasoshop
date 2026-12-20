import Link from "next/link";
import Footer from "@/app/components/Footer";
import { StoreIcon, WalletIcon, BarChartIcon, PercentIcon, EyeIcon, LockIcon, ShieldCheckIcon } from "@/app/components/Icons";
import SiteHeader from "@/app/components/SiteHeader";
import BottomNav from "@/app/components/BottomNav";
import PageReturnLink from "@/app/components/PageReturnLink";
import { getCurrentUser } from "@/lib/session";
import { getCategoriesTree } from "@/lib/queries/categories";

export const metadata = {
  title: "Devenir vendeur",
  description: "Ouvrez votre boutique sur Kimoxa : commissions claires, paiements sécurisés et visibilité auprès de milliers d'acheteurs.",
  alternates: { canonical: "/devenir-vendeur" },
};

export default async function DevenirVendeurPage() {
  const [user, categories] = await Promise.all([getCurrentUser(), getCategoriesTree()]);

  const steps = [
    { title: "Créez votre boutique", desc: "Renseignez le nom de votre boutique et vos informations de base. Le dépôt de votre pièce d'identité n'est pas obligatoire pour commencer." },
    { title: "Attendez l'approbation", desc: "Notre équipe examine et approuve votre boutique avant toute publication de produit ou vente." },
    { title: "Publiez jusqu'à 10 produits", desc: "Après approbation, ajoutez vos produits, photos, prix et stock. Vous pouvez vendre sans KYC dans la limite de 10 produits." },
    { title: "Obtenez le badge bleu (facultatif)", desc: "Faites vérifier votre identité par Kimoxa pour afficher le badge bleu et lever la limite de produits." },
    { title: "Vendez et soyez payé", desc: "Recevez vos commandes et le reversement de vos ventes via Mobile Money, selon les règles Kimoxa." },
  ];

  return (
    <div className="shell">
      <SiteHeader initialUser={user} categories={categories} />

      <div className="content">
        <PageReturnLink />
        <div className="page-header">
          <h1>Vendez sur Kimoxa</h1>
          <p>Rejoignez les boutiques qui vendent déjà partout au Burkina Faso, sans frais d'inscription.</p>
        </div>

        <div className="trust-strip trust-strip--seller">
          <div className="trust-item"><span className="trust-icon" style={{ color: "var(--gold-600)", display: "inline-flex" }}><StoreIcon size={20} /></span> Boutiques approuvées</div>
          <div className="trust-item"><span className="trust-icon" style={{ color: "var(--gold-600)", display: "inline-flex" }}><WalletIcon size={20} /></span> Paiement Mobile Money</div>
          <div className="trust-item"><span className="trust-icon" style={{ color: "var(--gold-600)", display: "inline-flex" }}><BarChartIcon size={20} /></span> Tableau de bord de vente</div>
          <div className="trust-item"><span className="trust-icon" style={{ color: "var(--gold-600)", display: "inline-flex" }}><PercentIcon size={20} /></span> Commission unique de 8%</div>
        </div>

        <div className="panel">
          <h2>Comment ça marche</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 20, marginTop: 16 }}>
            {steps.map((s, i) => (
              <div key={i}>
                <div style={{ fontWeight: 700, color: "var(--gold-600)", marginBottom: 4 }}>
                  {i + 1}. {s.title}
                </div>
                <p style={{ color: "var(--ink-400)", margin: 0, fontSize: "0.9rem" }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <h2>Une commission simple et transparente</h2>
          <p style={{ color: "var(--ink-400)", marginTop: -8, marginBottom: 16 }}>
            Pas de frais cachés, pas d'abonnement — vous ne payez que lorsque vous vendez.
          </p>
          <table>
            <thead>
              <tr>
                <th>Montant de la vente</th>
                <th>Commission Kimoxa (8%)</th>
                <th>Vous recevez</th>
              </tr>
            </thead>
            <tbody>
              {[5000, 20000, 100000].map((amount) => {
                const commission = Math.round(amount * 0.08);
                return (
                  <tr key={amount}>
                    <td>{amount.toLocaleString("fr-FR")} FCFA</td>
                    <td>{commission.toLocaleString("fr-FR")} FCFA</td>
                    <td style={{ fontWeight: 700, color: "var(--millet-600)" }}>
                      {(amount - commission).toLocaleString("fr-FR")} FCFA
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="panel">
          <h2>Vos avantages</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 20, marginTop: 16 }}>
            <div>
              <div style={{ marginBottom: 6, color: "var(--gold-600)" }}><EyeIcon size={26} /></div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>Visibilité</div>
              <p style={{ color: "var(--ink-400)", margin: 0, fontSize: "0.9rem" }}>
                Votre boutique apparaît dans le catalogue, les recherches et les recommandations vues par tous les acheteurs Kimoxa.
              </p>
            </div>
            <div>
              <div style={{ marginBottom: 6, color: "var(--gold-600)" }}><LockIcon size={26} /></div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>Paiement sécurisé</div>
              <p style={{ color: "var(--ink-400)", margin: 0, fontSize: "0.9rem" }}>
                Vos ventes sont suivies et reversées via Mobile Money, avec un historique clair de chaque transaction.
              </p>
            </div>
            <div>
              <div style={{ marginBottom: 6, color: "var(--gold-600)" }}><ShieldCheckIcon size={26} /></div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>Confiance vérifiée</div>
              <p style={{ color: "var(--ink-400)", margin: 0, fontSize: "0.9rem" }}>
                Après contrôle de votre pièce d'identité, le badge bleu confirme aux acheteurs que votre identité a été vérifiée par Kimoxa.
              </p>
            </div>
            <div>
              <div style={{ marginBottom: 6, color: "var(--gold-600)" }}><BarChartIcon size={26} /></div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>Suivi de vos ventes</div>
              <p style={{ color: "var(--ink-400)", margin: 0, fontSize: "0.9rem" }}>
                Un tableau de bord dédié : ventes du jour et du mois, commandes, stock, tout en un seul endroit.
              </p>
            </div>
          </div>
        </div>

        <div className="panel" style={{ textAlign: "center" }}>
          <h2>Prêt à vendre ?</h2>
          <p style={{ color: "var(--ink-400)" }}>
            L'inscription prend moins de 5 minutes. Munissez-vous de votre CNI, passeport ou permis de conduire.
          </p>
          <Link href="/register?role=vendor">
            <button className="btn btn-primary" style={{ fontSize: "1rem", padding: "12px 28px" }}>
              Créer ma boutique
            </button>
          </Link>
        </div>
      </div>

      <Footer />
      <BottomNav user={user} />
    </div>
  );
}
