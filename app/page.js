import TrustStrip from "@/app/components/TrustStrip";
import RoleRedirect from "@/app/components/RoleRedirect";
import { redirect } from "next/navigation";
import { getCategoriesTree } from "@/lib/queries/categories";
import { getCurrentUser } from "@/lib/session";
import { getActiveFlashSales } from "@/lib/queries/flashSales";
import { getNewArrivals } from "@/lib/queries/homepage";
import { getProducts } from "@/lib/queries/products";
import SiteHeader from "@/app/components/SiteHeader";
import BottomNav from "@/app/components/BottomNav";
import HeroCarousel from "@/app/components/HeroCarousel";
import Footer from "@/app/components/Footer";
import FlashSaleSection from "@/app/components/FlashSaleSection";
import HorizontalProductSection from "@/app/components/HorizontalProductSection";
import HomeFeed from "@/app/components/HomeFeed";

export const revalidate = 60;

export const metadata = {
  title: "Accueil",
  alternates: { canonical: "/" },
  description:
    "Kimoxa, la marketplace multi-vendeurs qui connecte l'Afrique qui vend à l'Afrique qui achète.",
};

export default async function HomePage() {
  let categories, user, flashSales, newArrivals;
  try {
    [categories, user, flashSales, newArrivals] = await Promise.all([
      getCategoriesTree(),
      getCurrentUser(),
      getActiveFlashSales(),
      getNewArrivals(),
    ]);
  } catch (err) {
    console.error("[page.js] Erreur chargement données accueil:", err.message);
    // Fallback : valeurs par défaut pour permettre le démarrage.
    categories = [];
    user = null;
    flashSales = [];
    newArrivals = [];
  }

  // Redirection automatique selon le rôle (PWA, bookmark, lien direct).
  // IMPORTANT : redirect() lance une exception NEXT_REDIRECT -> jamais dans un try/catch.
  let shopStatus = null;
  if (user?.role === "vendor") {
    try {
      const { default: sql } = await import("@/lib/db");
      const [shop] = await sql`SELECT status FROM shops WHERE vendor_id = ${user.id}`;
      shopStatus = shop?.status || null;
    } catch {
      // En cas d'indisponibilité DB, la page d'accueil reste accessible.
    }
  }
  if (user?.role === "admin") redirect("/admin/dashboard");
  if (user?.role === "vendor" && shopStatus === "active") redirect("/vendor/dashboard");

  const featuredIds = new Set([
    ...flashSales.map((product) => product.id),
    ...newArrivals.map((product) => product.id),
  ]);

  const feedResult = await getProducts({ sort: "newest" }, 24, null, user?.id ?? null);
  const feed = feedResult.products;

  return (
    <div className="shell">
      <h1 className="sr-only">Kimoxa, la marketplace des commerçants du Burkina Faso</h1>
      <SiteHeader initialUser={user} categories={categories} />
      <div className="woven-strip" />

      <HeroCarousel
        featuredProducts={newArrivals}
        flashSales={flashSales}
        categories={categories}
      />

      <TrustStrip />

      <FlashSaleSection initialProducts={flashSales} />

      <HorizontalProductSection
        title="Nouveautés"
        icon={null}
        seeAllHref={null}
        products={newArrivals}
        user={user}
      />

      <HomeFeed initialProducts={feed} user={user} excludeIds={featuredIds} />
      <Footer />
      <BottomNav user={user} />
    </div>
  );
}
