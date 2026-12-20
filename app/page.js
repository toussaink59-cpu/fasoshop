import TrustStrip from "@/app/components/TrustStrip";
import RoleRedirect from "@/app/components/RoleRedirect";
import { redirect } from "next/navigation";
import { unstable_cache } from "next/cache";
import { getCategoriesTree } from "@/lib/queries/categories";
import { getCurrentUser } from "@/lib/session";
import { getActiveFlashSales } from "@/lib/queries/flashSales";
import { getNewArrivals } from "@/lib/queries/homepage";
import { getProducts, getFavoriteProductIds } from "@/lib/queries/products";
import SiteHeader from "@/app/components/SiteHeader";
import BottomNav from "@/app/components/BottomNav";
import HeroCarousel from "@/app/components/HeroCarousel";
import Footer from "@/app/components/Footer";
import FlashSaleSection from "@/app/components/FlashSaleSection";
import HorizontalProductSection from "@/app/components/HorizontalProductSection";
import CategoryPillBar from "@/app/components/CategoryPillBar";
import HomeFeed from "@/app/components/HomeFeed";


// Les données publiques de l'accueil sont communes à tous les visiteurs.
// La session et les favoris restent volontairement hors cache.
const getCachedHomepagePublicData = unstable_cache(
  async () => {
    const [categories, flashSales, newArrivals, feedResult] = await Promise.all([
      getCategoriesTree(),
      getActiveFlashSales(),
      getNewArrivals(),
      // Le total global n'est pas affiché sur l'accueil : on ne le calcule pas.
      getProducts({ sort: "newest" }, 24, null, null, { includeTotal: false }),
    ]);

    return {
      categories,
      flashSales: flashSales.map((product) => ({
        ...product,
        flash_sale_ends_at:
          product.flash_sale_ends_at instanceof Date
            ? product.flash_sale_ends_at.toISOString()
            : product.flash_sale_ends_at,
      })),
      newArrivals: newArrivals.map((product) => ({
        ...product,
        created_at:
          product.created_at instanceof Date
            ? product.created_at.toISOString()
            : product.created_at,
      })),
      feedProducts: feedResult.products.map((product) => ({
        ...product,
        created_at:
          product.created_at instanceof Date
            ? product.created_at.toISOString()
            : product.created_at,
        is_favorited: false,
      })),
    };
  },
  ["homepage-public-data-v1"],
  {
    revalidate: 60,
    tags: ["homepage-public-data"],
  }
);

// Cette page dépend de la session et doit toujours être rendue à la requête.
// Les données communes restent optimisées via unstable_cache ci-dessus.
export const dynamic = "force-dynamic";
export const revalidate = 60;

export const metadata = {
  title: "Accueil",
  alternates: { canonical: "/" },
  description:
    "Kimoxa, la marketplace multi-vendeurs qui connecte l'Afrique qui vend à l'Afrique qui achète.",
};

export default async function HomePage() {
  let categories = [];
  let user = null;
  let flashSales = [];
  let newArrivals = [];
  let feedProducts = [];

  try {
    const [homeData, currentUser] = await Promise.all([
      getCachedHomepagePublicData(),
      getCurrentUser(),
    ]);
    categories = homeData.categories;
    flashSales = homeData.flashSales;
    newArrivals = homeData.newArrivals;
    feedProducts = homeData.feedProducts;
    user = currentUser;
  } catch (err) {
    console.error("[page.js] Erreur chargement données accueil:", err.message);
    // Fallback : valeurs par défaut pour permettre le démarrage.
  }

  // Redirection automatique selon le role (PWA, bookmark, lien direct)
  // IMPORTANT : redirect() lance une exception NEXT_REDIRECT -> jamais dans un try/catch
  let shopStatus = null;
  if (user?.role === "vendor") {
    try {
      const { default: sql } = await import("@/lib/db");
      const [shop] = await sql`SELECT status FROM shops WHERE vendor_id = ${user.id}`;
      shopStatus = shop?.status || null;
    } catch (e) { /* reste sur homepage */ }
  }
  if (user?.role === "admin") redirect("/admin/dashboard");
  if (user?.role === "vendor" && shopStatus === "active") redirect("/vendor/dashboard");


  const featuredIds = new Set([
    ...flashSales.map((p) => p.id),
    ...newArrivals.map((p) => p.id),
  ]);

  // Les favoris sont propres à chaque utilisateur et ne sont jamais partagés
  // dans le cache public de l'accueil.
  const favoriteIds = user?.id
    ? new Set(await getFavoriteProductIds(user.id, feedProducts.map((product) => product.id)))
    : new Set();
  const feed = feedProducts.map((product) => ({
    ...product,
    is_favorited: favoriteIds.has(Number(product.id)),
  }));

  return (
    <div className="shell">
      <h1 className="sr-only">Kimoxa, la marketplace des commerçants du Burkina Faso</h1>
      <SiteHeader initialUser={user} categories={categories} />
      <CategoryPillBar categories={categories} />
      <div className="woven-strip" />

      <HeroCarousel featuredProducts={newArrivals} />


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
