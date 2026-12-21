"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { hasDiscount, discountPercent } from "@/app/components/PriceDisplay";
import {
  BadgeCheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  StarIcon,
} from "@/app/components/Icons";
import KimoxaLogo from "@/app/components/KimoxaLogo";
import styles from "./HeroCarousel.module.css";

const AUTOPLAY_MS = 6500;
const SWIPE_THRESHOLD = 42;
const MAX_SLIDES = 3;

const BRAND_SLIDE = {
  key: "brand",
  type: "brand",
  href: "/shop",
  cta: "Explorer le catalogue",
};

function formatFcfa(value) {
  if (value === null || value === undefined || value === "") return "Prix indisponible";
  const amount = Number(value);
  return Number.isFinite(amount)
    ? amount.toLocaleString("fr-FR") + " FCFA"
    : "Prix indisponible";
}

function hasLiveFlashSale(product) {
  const end = product?.flash_sale_ends_at ? new Date(product.flash_sale_ends_at).getTime() : 0;
  return Number.isFinite(end) && end > Date.now();
}

function priorityOf(product) {
  if (hasLiveFlashSale(product)) return 4;
  if (hasDiscount(product)) return 3;
  if (product.is_sponsored) return 2;
  return 1;
}

function buildSlides(flashSales, featuredProducts) {
  const byId = new Map();
  [...(Array.isArray(flashSales) ? flashSales : []),
    ...(Array.isArray(featuredProducts) ? featuredProducts : [])].forEach((product) => {
    if (
      !product ||
      product.id == null ||
      byId.has(String(product.id)) ||
      !String(product.name || "").trim()
    ) return;
    const image = Array.isArray(product.images)
      ? product.images.find((value) => typeof value === "string" && value.trim())
      : null;
    if (!image || Number(product.stock_quantity) <= 0) return;
    byId.set(String(product.id), { ...product, images: [image] });
  });

  const products = Array.from(byId.values())
    .sort((a, b) => {
      const priorityDiff = priorityOf(b) - priorityOf(a);
      if (priorityDiff !== 0) return priorityDiff;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    })
    .slice(0, MAX_SLIDES);

  if (products.length === 0) return [BRAND_SLIDE];

  return products.map((product) => ({
    key: "product-" + product.id,
    type: "product",
    product,
    href: "/shop/" + product.id,
  }));
}

export default function HeroCarousel({
  featuredProducts = [],
  flashSales = [],
  dataError = false,
}) {
  const slides = useMemo(
    () => buildSlides(flashSales, featuredProducts),
    [flashSales, featuredProducts]
  );
  const count = slides.length;

  const [index, setIndex] = useState(0);
  const [manualPaused, setManualPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [brokenImages, setBrokenImages] = useState({});
  const [loadedImages, setLoadedImages] = useState({});
  const touchStartX = useRef(null);

  const paused = manualPaused || hovered || focused || reducedMotion;

  const goTo = useCallback((nextIndex) => {
    setIndex(((nextIndex % count) + count) % count);
  }, [count]);

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, count - 1)));
  }, [count]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mediaQuery.matches);
    update();
    mediaQuery.addEventListener?.("change", update);
    return () => mediaQuery.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    if (paused || count < 2) return undefined;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % count);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [paused, count]);

  function handleKeyDown(event) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(index - 1);
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(index + 1);
    }
  }

  function handleTouchStart(event) {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(event) {
    if (touchStartX.current == null) return;
    const endX = event.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    if (delta < -SWIPE_THRESHOLD) goTo(index + 1);
    if (delta > SWIPE_THRESHOLD) goTo(index - 1);
    touchStartX.current = null;
  }

  return (
    <section
      className={styles.hero}
      role="region"
      aria-roledescription="carrousel"
      aria-label="Sélection de produits Kimoxa"
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className={styles.viewport} aria-live="off">
        <div
          className={styles.track}
          style={{ transform: "translateX(-" + (index * 100) + "%)" }}
        >
          {slides.map((slide, slideIndex) => {
            const active = slideIndex === index;
            const product = slide.product;
            const discounted = product ? hasDiscount(product) : false;
            const reviewCount = product ? Number(product.review_count) || 0 : 0;
            const imageIsBroken = Boolean(brokenImages[slide.key]);
            const imageIsLoaded = Boolean(loadedImages[slide.key]);
            const timedSale = hasLiveFlashSale(product);
            const description = typeof product?.description === "string"
              ? product.description.trim()
              : "";
            const titleWords = product?.name ? String(product.name).trim().split(/\s+/) : [];
            const accentWord = titleWords.length > 1 ? titleWords.pop() : titleWords[0] || "";
            const titleLead = titleWords.length > 0 ? titleWords.join(" ") : "";
            const eyebrow = timedSale
              ? "Vente flash"
              : discounted
                ? "Prix réduit · -" + discountPercent(product) + "%"
                : product?.is_sponsored
                  ? "Mis en avant"
                  : "À découvrir";

            return (
              <article
                key={slide.key}
                className={styles.slide}
                role="group"
                aria-roledescription="diapositive"
                aria-label={(slideIndex + 1) + " sur " + count}
                inert={active ? undefined : ""}
              >
                <div className={styles.copy}>
                  {product ? (
                    <>
                      <span className={styles.eyebrow}>{eyebrow}</span>
                      <h2 className={styles.title}>
                        {titleLead ? <>{titleLead} </> : null}
                        <span className={styles.titleAccent}>{accentWord}</span>
                      </h2>
                      {description && (
                        <p className={styles.subtitle}>{description}</p>
                      )}
                      <div className={styles.meta}>
                        {product.shop_name && (
                          <span className={styles.shop}>
                            {product.shop_name}
                            {product.shop_verified === true && (
                              <BadgeCheckIcon
                                size={14}
                                className={styles.verified}
                                aria-label="Identité du vendeur vérifiée"
                              />
                            )}
                          </span>
                        )}
                        {reviewCount > 0 && (
                          <span className={styles.rating}>
                            <StarIcon size={13} className={styles.star} aria-hidden="true" />
                            {Number(product.avg_rating).toFixed(1)}
                            <span className={styles.reviews}>
                              ({reviewCount} avis)
                            </span>
                          </span>
                        )}
                      </div>
                      <p className={styles.priceRow}>
                        {discounted && (
                          <span className={styles.priceOld}>
                            {formatFcfa(product.compare_at_price)}
                          </span>
                        )}
                        <strong className={styles.price}>
                          {formatFcfa(product.price)}
                        </strong>
                      </p>
                    </>
                  ) : (
                    <>
                      <span className={styles.eyebrow}>
                        {dataError ? "Kimoxa · information" : "Bienvenue sur Kimoxa"}
                      </span>
                      <h2 className={styles.brandTitle}>
                        Achetez local.
                        <span>Soutenez les commerçants.</span>
                      </h2>
                      <p className={styles.subtitle}>
                        {dataError
                          ? "Le catalogue est momentanément indisponible. Réessayez un peu plus tard."
                          : "La marketplace qui connecte l'Afrique qui vend à l'Afrique qui achète."}
                      </p>
                    </>
                  )}

                  <Link className={styles.cta} href={slide.href}>
                    {slide.cta || "Voir le produit"}
                    <ChevronRightIcon size={17} aria-hidden="true" />
                  </Link>
                </div>

                <div
                  className={[
                    styles.visual,
                    !product || imageIsBroken ? styles.visualFallback : "",
                    product && !imageIsLoaded && !imageIsBroken ? styles.visualLoading : "",
                  ].filter(Boolean).join(" ")}
                >
                  {product && !imageIsBroken ? (
                    <Image
                      src={product.images[0]}
                      alt={product.name}
                      fill
                      className={styles.img}
                      sizes="(max-width: 767px) 42vw, (max-width: 1100px) 38vw, 440px"
                      priority={slideIndex === 0}
                      loading={slideIndex === 0 ? undefined : "lazy"}
                      onLoad={() => setLoadedImages((state) => ({ ...state, [slide.key]: true }))}
                      onError={() => setBrokenImages((state) => ({ ...state, [slide.key]: true }))}
                    />
                  ) : (
                    <div className={styles.brandVisual}>
                      <KimoxaLogo light size={58} />
                      <span>La marketplace locale</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {count > 1 && (
        <div className={styles.controls}>
          <div className={styles.dots} aria-label="Choisir une diapositive">
            {slides.map((slide, slideIndex) => (
              <button
                key={slide.key}
                type="button"
                className={slideIndex === index ? styles.dotActive : styles.dot}
                aria-label={"Aller à la diapositive " + (slideIndex + 1)}
                aria-current={slideIndex === index ? "true" : undefined}
                onClick={() => goTo(slideIndex)}
              />
            ))}
          </div>
          <button
            type="button"
            className={styles.pauseButton}
            onClick={() => setManualPaused((value) => !value)}
            aria-pressed={manualPaused}
            aria-label={manualPaused ? "Reprendre le carrousel" : "Mettre le carrousel en pause"}
            disabled={reducedMotion}
          >
            {reducedMotion ? "Animations réduites" : manualPaused ? "Reprendre" : "Pause"}
          </button>
        </div>
      )}

      {count > 1 && (
        <>
          <button
            type="button"
            className={styles.arrow + " " + styles.arrowPrev}
            onClick={() => goTo(index - 1)}
            aria-label="Diapositive précédente"
          >
            <ChevronLeftIcon size={18} />
          </button>
          <button
            type="button"
            className={styles.arrow + " " + styles.arrowNext}
            onClick={() => goTo(index + 1)}
            aria-label="Diapositive suivante"
          >
            <ChevronRightIcon size={18} />
          </button>
        </>
      )}
    </section>
  );
}
