import Footer from "@/app/components/Footer";
import SiteHeader from "@/app/components/SiteHeader";
import BottomNav from "@/app/components/BottomNav";
import PageReturnLink from "@/app/components/PageReturnLink";
import { getCurrentUser } from "@/lib/session";
import { getCategoriesTree } from "@/lib/queries/categories";

export const metadata = {
  title: "Questions fréquentes",
  description: "Réponses aux questions fréquentes sur les paiements, la livraison, les retours et la vente sur Kimoxa.",
  alternates: { canonical: "/faq" },
};

const FAQS = [
  {
    q: "Comment payer ma commande ?",
    a: "Toutes les commandes et réservations doivent être payées en ligne par Mobile Money (Orange Money ou Moov Money). Le vendeur ne reçoit la commande qu'après confirmation du paiement. Le paiement à la livraison n'est pas disponible.",
  },
  {
    q: "Comment savoir si une boutique est fiable ?",
    a: "Toutes les boutiques actives ont été approuvées par notre équipe avant de pouvoir vendre. Le badge bleu distingue les vendeurs dont l'identité a également été vérifiée par Kimoxa. Une boutique approuvée peut vendre sans KYC avec une limite de 10 produits.",
  },
  {
    q: "Combien de temps prend la livraison ?",
    a: "Le délai dépend du vendeur et de votre localisation. Il est généralement précisé sur la fiche produit ou communiqué après la commande.",
  },
  {
    q: "Comment devenir vendeur sur Kimoxa ?",
    a: "Rendez-vous sur la page 'Devenir vendeur' et créez votre boutique. Notre équipe doit l'approuver avant toute publication. Après approbation, vous pouvez vendre jusqu'à 10 produits sans KYC. La vérification d'identité est facultative : elle permet d'obtenir le badge bleu et de lever le plafond.",
  },
  {
    q: "Quels sont les frais pour un vendeur ?",
    a: "L'inscription est gratuite. Kimoxa prélève uniquement une commission de 8% sur chaque vente réalisée.",
  },
  {
    q: "Que faire si mon produit n'arrive pas ?",
    a: "Contactez d'abord le vendeur depuis votre page 'Mes commandes'. Si le problème persiste, notre support peut intervenir.",
  },
];

export default async function FAQPage() {
  const [user, categories] = await Promise.all([getCurrentUser(), getCategoriesTree()]);

  return (
    <div className="shell">
      <SiteHeader initialUser={user} categories={categories} />

      <div className="content" style={{ maxWidth: 720, margin: "0 auto" }}>
        <PageReturnLink />
        <div className="page-header">
          <h1>Questions fréquentes</h1>
        </div>

        <div className="panel">
          {FAQS.map((item, i) => (
            <div key={i} style={{ marginBottom: 20 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>{item.q}</div>
              <p style={{ color: "var(--ink-400)", margin: 0 }}>{item.a}</p>
            </div>
          ))}
        </div>
      </div>

      <Footer />
      <BottomNav user={user} />
    </div>
  );
}
