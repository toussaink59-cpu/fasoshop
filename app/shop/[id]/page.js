import { getRelatedProducts } from "@/lib/queries/homepage";
﻿import { notFound } from "next/navigation";
import { getSiteUrl } from "@/lib/siteUrl";
import { getProductDetail, getProductReviews } from "@/lib/queries/productDetail";
import { getCurrentUser } from "@/lib/session";
import { getCategoriesTree } from "@/lib/queries/categories";
import { productJsonLd } from "@/lib/structuredData";
import ProductDetailClient from "@/app/shop/[id]/ProductDetailClient";

export async function generateMetadata({ params }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return { title: "Produit introuvable", robots: { index: false } };
  const product = await getProductDetail(id);
  if (!product) return { title: "Produit introuvable", robots: { index: false } };

  return {
    title: product.name,
    alternates: { canonical: `/shop/${id}` },
    description: product.description
      ? product.description.slice(0, 160)
            : `${product.name} — achetez en toute confiance sur Kimoxa.`,
    openGraph: {
      title: product.name,
      description: product.description || undefined,
      images: product.images?.[0] ? [product.images[0]] : undefined,
    },
  };
}

export default async function ProductDetailPage({ params }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  const [product, initialReviews, user, categories] = await Promise.all([
    getProductDetail(id),
    getProductReviews(id),
    getCurrentUser(),
    getCategoriesTree(),
  ]);

  // Code HTTP 404 réel (et non une page 200) pour éviter les « soft 404 » dans Google.
  if (!product) notFound();

  const related = await getRelatedProducts(Number(id), product.category_slug);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: productJsonLd(
            product,
            `${getSiteUrl()}/shop/${id}`
          ),
        }}
      />
      <ProductDetailClient
        id={id}
        product={product}
        initialReviews={initialReviews}
        initialUser={user}
        categories={categories}
        related={related}
      />
    </>
  );
}
