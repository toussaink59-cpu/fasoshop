import { Suspense } from "react";
import { redirect } from "next/navigation";
import TrustStrip from "@/app/components/TrustStrip";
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
import HomeCategoryShortcuts from "@/app/components/HomeCategoryShortcuts";
import HomeSearchRow from "@/app/components/HomeSearchRow";
import HomePromoBanner from "@/app/components/HomePromoBanner";
import HomeLoadingSkeleton from "@/app/components/HomeLoadingSkeleton";
import HomeFeed from "@/app/components/HomeFeed";

export const revalidate = 60;

export const metadata = {
  title: "Accueil",
  alternates: { canonical: "/" },
  description:
    "Kimoxa, la marketplace multi-vendeurs qui connecte l'Afrique qui vend à l'Afrique qui achète.",
};

async function loadHomepageData() {
  const results = await Promise.allSettled([
    getCategoriesTree({ throwOnError: true }),
    getCurrentUser(),
    getActiveFlashSales({ throwOnError: true }),
    getNewArrivals(8, { throwOnError: true }),
  ]);

  const value = (result, fallback) =>
    result.status === "fulfilled" ? result.value : fallback;
  const user = value(results[1], null);

  const feedResult = await Promise.allSettled([
    getProducts({ sort: "newest" }, 24, null, user?.id ?? null),
  ]);

  const feedValue = feedResult[0].status === "fulfilled"
    ? feedResult[0].value
    : { products: [] };

  return {
    categories: value(results[0], []),
    user,
    flashSales: value(results[2], []),
    newArrivals: value(results[3], []),
    feed: feedValue.products || [],
    heroError: results[3].status === "rejected",
    categoryError: results[0].status === "rejected",
    feedError: feedResult[0].status === "rejected",
  };
}

async function HomeContent({ dataPromise }) {
  const data = await dataPromise;
  const categories = data.categories;
  const user = data.user;
  const flashSales = data.flashSales;
  const newArrivals = data.newArrivals;
  const featuredIds = new Set([
    ...flashSales.map((product) => product.id),
    ...newArrivals.map((product) => product.id),
  ]);

  // Redirection automatique selon le rôle : redirect() reste hors du try/catch.
  let shopStatus = null;
  if (user?.role === "vendor") {
    try {
      const { default: sql } = await import("@/lib/db");
      const [shop] = await sql\`SELECT status FROM shops WHERE vendor_id = \${user.id}\`;
      shopStatus = shop?.status || null;
    } catch (error) {
      console.error("[page.js] Impossible de vérifier le statut boutique:", error?.message);
    }
  }
  if (user?.role === "admin") redirect("/admin/dashboard");
  if (user?.role === "vendor" && shopStatus === "active") redirect("/vendor/dashboard");

  return (
    <div className="shell home-shell">
      <h1 className="sr-only">Kimoxa, la marketplace des commerçants du Burkina Faso</h1>
      <SiteHeader
        initialUser={user}
        categories={categories}
        showSearch={false}
        showNotifications
      />
      <HomeSearchRow />
      <div className="woven-strip" aria-hidden="true" />

      <main className="home-main">
        <HeroCarousel
          featuredProducts={newArrivals}
          flashSales={flashSales}
          dataError={data.heroError}
        />
        <HomeCategoryShortcuts
          categories={categories}
          hasError={data.categoryError}
        />
        <HomePromoBanner products={newArrivals} />
        <TrustStrip />
        <FlashSaleSection initialProducts={flashSales} />

        <HorizontalProductSection
          title="Nouveautés"
          icon={null}
          seeAllHref={null}
          products={newArrivals}
          user={user}
        />

        <HomeFeed
          initialProducts={data.feed}
          user={user}
          excludeIds={featuredIds}
        />
        {data.feedError && (
          <p className="home-feed-error" role="status">
            Certaines recommandations ne sont pas disponibles pour le moment.
          </p>
        )}
      </main>
      <Footer />
      <BottomNav user={user} />
    </div>
  );
}

export default function HomePage() {
  const dataPromise = loadHomepageData();
  return (
    <Suspense fallback={<HomeLoadingSkeleton />}>
      <HomeContent dataPromise={dataPromise} />
    </Suspense>
  );
}
