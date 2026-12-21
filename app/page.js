import {Suspense} from "react";
import {redirect} from "next/navigation";
import TrustStrip from "@/app/components/TrustStrip";
import {getCategoriesTree} from "@/lib/queries/categories";
import {getCurrentUser} from "@/lib/session";
import {getActiveFlashSales} from "@/lib/queries/flashSales";
import {getNewArrivals} from "@/lib/queries/homepage";
import {getProducts} from "@/lib/queries/products";
import {hasDiscount} from "@/app/components/PriceDisplay";
import SiteHeader from "@/app/components/SiteHeader";
import BottomNav from "@/app/components/BottomNav";
import HeroCarousel from "@/app/components/HeroCarousel";
import CategoryQuickLinks from "@/app/components/CategoryQuickLinks";
import HomeFeaturedProducts from "@/app/components/HomeFeaturedProducts";
import HomePromotionBanner from "@/app/components/HomePromotionBanner";
import HomepageLoading from "@/app/components/HomepageLoading";
import Footer from "@/app/components/Footer";
import FlashSaleSection from "@/app/components/FlashSaleSection";
import HomeFeed from "@/app/components/HomeFeed";
export const revalidate=60;
export const metadata={title:"Accueil",alternates:{canonical:"/"},description:"Kimoxa, la marketplace multi-vendeurs qui connecte l'Afrique qui vend à l'Afrique qui achète."};
function rankHeroProduct(p){const live=Boolean(p.flash_sale_ends_at&&new Date(p.flash_sale_ends_at).getTime()>Date.now());if(live)return 0;if(hasDiscount(p))return 1;if(p.is_sponsored)return 2;return 3;}
async function HomePageContent(){
 const [catRes,userRes,flashRes,arrivalRes]=await Promise.allSettled([getCategoriesTree({throwOnError:true}),getCurrentUser(),getActiveFlashSales({throwOnError:true}),getNewArrivals(8,{throwOnError:true})]);
 const categories=catRes.status==="fulfilled"?catRes.value:[],user=userRes.status==="fulfilled"?userRes.value:null,flashSales=flashRes.status==="fulfilled"?flashRes.value:[],newArrivals=arrivalRes.status==="fulfilled"?arrivalRes.value:[];
 const heroStatus=arrivalRes.status==="rejected"?"error":(newArrivals.length?"ready":"empty");
 let shopStatus=null;
 if(user?.role==="vendor"){try{const {default:sql}=await import("@/lib/db");const userId=Number(user.id);if(Number.isSafeInteger(userId)&&userId>0){const [shop]=await sql.unsafe("SELECT status FROM shops WHERE vendor_id = "+userId);shopStatus=shop?.status||null;}}catch(error){console.error("[page.js] Erreur de vérification boutique:",error.message);}}
 if(user?.role==="admin")redirect("/admin/dashboard");
 if(user?.role==="vendor"&&shopStatus==="active")redirect("/vendor/dashboard");
 const unique=new Map();[...flashSales,...newArrivals].forEach(p=>{if(p?.id&&!unique.has(String(p.id)))unique.set(String(p.id),p);});
 const heroProducts=[...unique.values()].filter(p=>Number(p.stock_quantity)>0&&Array.isArray(p.images)&&p.images[0]).sort((a,b)=>rankHeroProduct(a)-rankHeroProduct(b)).slice(0,5);
 const featuredIds=new Set(newArrivals.map(p=>p.id));flashSales.forEach(p=>featuredIds.add(p.id));
 const feedResult=await getProducts({sort:"newest"},24,null,user?.id??null);
 return <div className="shell">
  <h1 className="sr-only">Kimoxa, la marketplace des commerçants du Burkina Faso</h1>
  <SiteHeader initialUser={user} categories={categories} homeLayout showFilterButton/>
  <div className="woven-strip"/>
  <main className="homepage-reference">
   <HeroCarousel featuredProducts={heroProducts} status={heroStatus}/>
   <CategoryQuickLinks categories={categories}/>
   <HomeFeaturedProducts products={newArrivals} user={user} status={heroStatus}/>
   <HomePromotionBanner products={newArrivals}/>
   <TrustStrip/><FlashSaleSection initialProducts={flashSales}/>
   <HomeFeed initialProducts={feedResult.products} user={user} excludeIds={featuredIds}/>
  </main>
  <Footer/><BottomNav user={user}/>
 </div>;
}
export default function HomePage(){return <Suspense fallback={<HomepageLoading/>}><HomePageContent/></Suspense>;}
