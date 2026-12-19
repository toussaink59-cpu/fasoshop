import Link from "next/link";
import { getCurrentUser } from "@/lib/session";
import { getCategoriesTree } from "@/lib/queries/categories";
import SiteHeader from "@/app/components/SiteHeader";
import Footer from "@/app/components/Footer";
import BottomNav from "@/app/components/BottomNav";

export const metadata = {
  title: "Page introuvable",
  robots: { index: false },
};

export default async function NotFound() {
  // Une 404 ne doit jamais échouer à cause de la base ou de la session.
  let user = null;
  let categories = [];
  try {
    [user, categories] = await Promise.all([getCurrentUser(), getCategoriesTree()]);
  } catch {
    /* repli : en-tête sans données */
  }

  return (
    <div className="shell">
      <SiteHeader initialUser={user} categories={categories} />
      <main className="not-found">
        <p className="not-found-code">404</p>
        <h1>Page introuvable</h1>
        <p>
          Cette page n’existe pas ou a été déplacée. Retournez au catalogue pour continuer vos achats.
        </p>
        <Link href="/" className="not-found-cta">Retour à l’accueil</Link>
      </main>
      <Footer />
      <BottomNav user={user} />
    </div>
  );
}
