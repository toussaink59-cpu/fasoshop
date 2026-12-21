"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { hasDiscount, discountPercent } from "@/app/components/PriceDisplay";
import {
  BadgeCheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  StarIcon,
  ZapIcon,
} from "@/app/components/Icons";
import {
  buildHeroSlides,
  clampHeroIndex,
  formatHeroEndDate,
  formatHeroFcfa,
} from "./hero-carousel-utils.mjs";
import styles from "./HeroCarousel.module.css";

const AUTOPLAY_MS = 6000;
const SWIPE_THRESHOLD = 40;
const MAX_SHORTCUTS = 8;

function eyebrowFor(slide, product) {
  if (slide.kind === "flash") {
    const end = product.flash_sale_ends_at
      ? formatHeroEndDate(product.flash_sale_ends_at)
      : null;
    return end ? "Vente flash · jusqu'au " + end : "Vente flash";
  }

  return hasDiscount(product) ? "Promo" : "Nouveauté";
}

export default function HeroCarousel({
  featuredProducts = [],
  flashSales = [],
  categories = [],
  showCategories = true,
}) {
  const slides = useMemo(
    () => buildHeroSlides(flashSales, featuredProducts),
    [flashSales, featuredProducts]
  );
  const count = slides.length;

  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [touching, setTouching] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [broken, setBroken] = useState({});
  const touchX = useRef(null);
  const labelId = useId();

  // Garde un index valide même si le catalogue change pendant que la page est ouverte.
  const activeIndex = clampHeroIndex(index, count);

  useEffect(() => {
    if (index !== activeIndex) setIndex(activeIndex);
  }, [index, activeIndex]);

  const goTo = useCallback(
    (nextIndex) => {
      setIndex(((nextIndex % count) + count) % count);
    },
    [count]
  );

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReducedMotion(media.matches);
    apply();

    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", apply);
      return () => media.removeEventListener("change", apply);
    }

    media.addListener?.(apply);
    return () => media.removeListener?.(apply);
  }, []);

  const autoplayOn =
    !hovered &&
    !focusWithin &&
    !touching &&
    !userPaused &&
    !reducedMotion &&
    count > 1;

  useEffect(() => {
    if (!autoplayOn) return undefined;

    const timer = setInterval(() => {
      setIndex((current) => (clampHeroIndex(current, count) + 1) % count);
    }, AUTOPLAY_MS);

    return () => clearInterval(timer);
  }, [autoplayOn, count]);

  function handleKeyDown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(activeIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(activeIndex + 1);
    }
  }

  function handleTouchStart(event) {
    const touch = event.touches && event.touches[0];
    if (!touch) return;

    touchX.current = touch.clientX;
    setTouching(true);
  }

  function handleTouchEnd(event) {
    const startX = touchX.current;
    const touch = event.changedTouches && event.changedTouches[0];
    const endX = touch ? touch.clientX : null;

    if (startX !== null && endX !== null) {
      const deltaX = endX - startX;
      if (deltaX < -SWIPE_THRESHOLD) goTo(activeIndex + 1);
      if (deltaX > SWIPE_THRESHOLD) goTo(activeIndex - 1);
    }

    touchX.current = null;
    setTouching(false);
  }

  function handleTouchCancel() {
    touchX.current = null;
    setTouching(false);
  }

  const shortcuts = showCategories
    ? (Array.isArray(categories) ? categories : [])
        .filter(
          (category) =>
            category &&
            category.id !== null &&
            category.id !== undefined &&
            typeof category.slug === "string" &&
            category.slug.trim() &&
            typeof category.name === "string" &&
            category.name.trim()
        )
        .slice(0, MAX_SHORTCUTS)
    : [];

  return (
    <>
      <section
        className={styles.hero}
        role="region"
        aria-roledescription="carrousel"
        aria-labelledby={labelId}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocusCapture={() => setFocusWithin(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setFocusWithin(false);
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        <span className={styles.glow} aria-hidden="true" />

        <h2 id={labelId} className={styles.srOnly}>
          Sélection Kimoxa
        </h2>

        <div className={styles.viewport} aria-live={autoplayOn ? "off" : "polite"}>
          <div
            className={styles.track}
            style={{ transform: "translateX(-" + activeIndex * 100 + "%)" }}
          >
            {slides.map((slide, slideIndex) => {
              const active = slideIndex === activeIndex;
              const product = slide.product;
              const discounted = product ? hasDiscount(product) : false;
              const percent = discounted ? discountPercent(product) : 0;
              const rating = product ? Number(product.avg_rating) || 0 : 0;
              const reviews = product ? Number(product.review_count) || 0 : 0;
              const price = product ? formatHeroFcfa(product.price) : null;
              const showImage =
                product &&
                product.images &&
                product.images[0] &&
                !broken[slide.key];

              return (
                <div
                  key={slide.key}
                  className={styles.slide}
                  role="group"
                  aria-roledescription="diapositive"
                  aria-label={
                    String(slideIndex + 1) +
                    " sur " +
                    count +
                    (product ? " : " + product.name : " : Kimoxa")
                  }
                  inert={active ? undefined : ""}
                >
                  <div className={styles.copy}>
                    {slide.type === "brand" ? (
                      <>
                        <span className={styles.eyebrow}>{slide.eyebrow}</span>
                        <p className={styles.title}>
                          {slide.titleLead}{" "}
                          <span className={styles.accent}>{slide.titleAccent}</span>
                        </p>
                        <p className={styles.subtitle}>{slide.subtitle}</p>
                      </>
                    ) : (
                      <>
                        <span className={styles.eyebrow}>
                          {slide.kind === "flash" && (
                            <ZapIcon size={11} aria-hidden="true" />
                          )}
                          {eyebrowFor(slide, product)}
                        </span>

                        <p className={styles.title}>{product.name}</p>

                        <div className={styles.meta}>
                          <span className={styles.shop}>
                            {product.shop_name || "Boutique Kimoxa"}
                            {product.shop_verified === true && (
                              <>
                                <BadgeCheckIcon
                                  size={13}
                                  className={styles.verified}
                                  aria-hidden="true"
                                />
                                <span className={styles.srOnly}>
                                  Vendeur vérifié
                                </span>
                              </>
                            )}
                          </span>

                          {reviews > 0 && (
                            <span className={styles.rating}>
                              <StarIcon
                                size={12}
                                className={styles.star}
                                aria-hidden="true"
                              />
                              {rating.toFixed(1)}
                              <span className={styles.reviews}>
                                ({reviews})
                              </span>
                            </span>
                          )}
                        </div>

                        <p className={styles.priceRow}>
                          <span className={styles.price}>
                            {price || "Prix indisponible"}
                          </span>
                          {discounted && (
                            <span className={styles.priceOld}>
                              {formatHeroFcfa(product.compare_at_price)}
                            </span>
                          )}
                        </p>
                      </>
                    )}

                    <Link
                      className={styles.cta}
                      href={slide.href}
                      tabIndex={active ? 0 : -1}
                    >
                      {slide.type === "brand"
                        ? slide.cta
                        : "Voir le produit"}
                      <ChevronRightIcon size={16} aria-hidden="true" />
                    </Link>
                  </div>

                  <div className={styles.visual}>
                    {slide.type === "product" && showImage ? (
                      <>
                        <Image
                          src={product.images[0]}
                          alt={product.name}
                          fill
                          className={styles.img}
                          sizes="(max-width: 767px) 36vw, 300px"
                          loading={active ? "eager" : "lazy"}
                          onError={() =>
                            setBroken((previous) => ({
                              ...previous,
                              [slide.key]: true,
                            }))
                          }
                        />
                        {percent > 0 && (
                          <span
                            className={styles.badge}
                            aria-label={"Réduction de " + percent + " pour cent"}
                          >
                            -{percent}%
                          </span>
                        )}
                      </>
                    ) : (
                      <div className={styles.logoBox} aria-hidden="true">
                        <svg width="46" height="46" viewBox="0 0 64 64">
                          <path
                            d="M10 4h16l9 9-11 11 11 11-9 9H10l11-11L10 21z"
                            fill="var(--surface-dark)"
                          />
                          <path
                            d="M54 4L30 32l24 28H42L18 32 42 4z"
                            fill="var(--gold)"
                          />
                          <circle cx="31" cy="32" r="5" fill="#FFFFFF" />
                        </svg>
                        <span className={styles.logoWord}>KIMOXA</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {count > 1 && (
          <>
            <button
              type="button"
              className={styles.arrow + " " + styles.arrowPrev}
              onClick={() => goTo(activeIndex - 1)}
              aria-label="Diapositive précédente"
            >
              <ChevronLeftIcon size={18} aria-hidden="true" />
            </button>

            <button
              type="button"
              className={styles.arrow + " " + styles.arrowNext}
              onClick={() => goTo(activeIndex + 1)}
              aria-label="Diapositive suivante"
            >
              <ChevronRightIcon size={18} aria-hidden="true" />
            </button>

            <div className={styles.controls} role="group" aria-label="Commandes du carrousel">
              <div className={styles.dots}>
                {slides.map((slide, slideIndex) => (
                  <button
                    key={slide.key}
                    type="button"
                    className={
                      slideIndex === activeIndex
                        ? styles.dot + " " + styles.dotActive
                        : styles.dot
                    }
                    aria-label={"Aller à la diapositive " + (slideIndex + 1)}
                    aria-current={slideIndex === activeIndex ? "true" : undefined}
                    onClick={() => goTo(slideIndex)}
                  />
                ))}
              </div>

              {!reducedMotion && (
                <button
                  type="button"
                  className={styles.pause}
                  onClick={() => setUserPaused((value) => !value)}
                  aria-label={
                    userPaused
                      ? "Reprendre le défilement"
                      : "Mettre le défilement en pause"
                  }
                  aria-pressed={userPaused}
                >
                  {userPaused ? (
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                      <path d="M2 1l7 4-7 4z" fill="currentColor" />
                    </svg>
                  ) : (
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                      <rect x="1.5" y="1" width="2.6" height="8" fill="currentColor" />
                      <rect x="5.9" y="1" width="2.6" height="8" fill="currentColor" />
                    </svg>
                  )}
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {shortcuts.length > 0 && (
        <nav className={styles.shortcuts} aria-label="Raccourcis catégories principales">
          {shortcuts.map((category) => (
            <Link
              key={String(category.id)}
              href={"/shop?category=" + encodeURIComponent(category.slug)}
              className={styles.shortcut}
            >
              <span className={styles.shortcutIcon} aria-hidden="true">
                {category.emoji ||
                  String(category.name || "?").charAt(0).toUpperCase()}
              </span>
              <span className={styles.shortcutLabel}>{category.name}</span>
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
