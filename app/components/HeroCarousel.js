"use client";
import { useCallback,useEffect,useId,useRef,useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { hasDiscount,discountPercent } from "@/app/components/PriceDisplay";
import { ChevronLeftIcon,ChevronRightIcon,StarIcon } from "@/app/components/Icons";
import KimoxaLogo from "@/app/components/KimoxaLogo";
import styles from "./HeroCarousel.module.css";
const AUTOPLAY_MS=6000, SWIPE_THRESHOLD=40, MAX_SLIDES=5;
function formatFcfa(value){const n=Number(value);return Number.isFinite(n)?n.toLocaleString("fr-FR")+" FCFA":"Prix indisponible";}
function liveSale(p){return Boolean(p?.flash_sale_ends_at&&new Date(p.flash_sale_ends_at).getTime()>Date.now());}
function eyebrow(p){if(liveSale(p))return "Vente flash";if(hasDiscount(p))return "Prix réduit · -"+discountPercent(p)+"%";if(p?.is_sponsored)return "Sponsorisé";return p?.category_name||"À découvrir";}
function buildSlides(products){const seen=new Set();return (Array.isArray(products)?products:[]).filter(p=>{if(!p?.id||seen.has(String(p.id))||!Array.isArray(p.images)||!p.images[0]||Number(p.stock_quantity)<=0)return false;seen.add(String(p.id));return true;}).slice(0,MAX_SLIDES);}
export default function HeroCarousel({featuredProducts=[],status="ready"}){
 const router=useRouter(),slides=buildSlides(featuredProducts),count=slides.length,labelId=useId(),touchStartX=useRef(null);
 const [index,setIndex]=useState(0),[manualPause,setManualPause]=useState(false),[interactionPause,setInteractionPause]=useState(false),[reducedMotion,setReducedMotion]=useState(false),[brokenImages,setBrokenImages]=useState({});
 const goTo=useCallback(i=>{if(count)setIndex(((i%count)+count)%count);},[count]);
 useEffect(()=>{setIndex(0);setBrokenImages({});},[count]);
 useEffect(()=>{if(!window.matchMedia)return;const mq=window.matchMedia("(prefers-reduced-motion: reduce)"),update=()=>setReducedMotion(mq.matches);update();mq.addEventListener?.("change",update);return()=>mq.removeEventListener?.("change",update);},[]);
 useEffect(()=>{if(count<2||manualPause||interactionPause||reducedMotion)return;const t=window.setInterval(()=>setIndex(i=>(i+1)%count),AUTOPLAY_MS);return()=>window.clearInterval(t);},[count,manualPause,interactionPause,reducedMotion]);
 function onKeyDown(e){if(e.key==="ArrowLeft"){e.preventDefault();goTo(index-1);}if(e.key==="ArrowRight"){e.preventDefault();goTo(index+1);}}
 function onTouchEnd(e){if(touchStartX.current===null){setInteractionPause(false);return;}const dx=e.changedTouches[0].clientX-touchStartX.current;if(dx<=-SWIPE_THRESHOLD)goTo(index+1);if(dx>=SWIPE_THRESHOLD)goTo(index-1);touchStartX.current=null;setInteractionPause(false);}
 if(status==="error"||count===0){const failed=status==="error";return <section className={styles.hero} aria-labelledby={labelId}><div className={styles.fallback}><div className={styles.fallbackCopy}><span className={styles.eyebrow}>KIMOXA</span><h2 id={labelId}>{failed?"Le catalogue est momentanément indisponible.":"Découvrez les produits des boutiques Kimoxa."}</h2><p>{failed?"Une erreur empêche le chargement des produits.":"Parcourez les articles actuellement proposés sur la marketplace."}</p><div className={styles.fallbackActions}><Link className={styles.cta} href="/shop">Voir le catalogue <span aria-hidden="true">→</span></Link>{failed?<button type="button" className={styles.retry} onClick={()=>router.refresh()}>Réessayer</button>:null}</div></div><div className={styles.fallbackMark} aria-hidden="true"><KimoxaLogo light size={58}/></div></div></section>;}
 return (
  <section className={styles.hero} role="region" aria-roledescription="carrousel" aria-labelledby={labelId} onKeyDown={onKeyDown}
   onMouseEnter={()=>setInteractionPause(true)} onMouseLeave={()=>setInteractionPause(false)} onFocusCapture={()=>setInteractionPause(true)}
   onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setInteractionPause(false);}}
   onTouchStart={e=>{touchStartX.current=e.touches[0].clientX;setInteractionPause(true);}} onTouchEnd={onTouchEnd}
   onTouchCancel={()=>{touchStartX.current=null;setInteractionPause(false);}}>
   <h2 id={labelId} className={styles.srOnly}>Produits à découvrir sur Kimoxa</h2>
   <div className={styles.viewport} aria-live={interactionPause?"polite":"off"}>
    <div className={styles.track} style={{transform:"translateX(-"+index*100+"%)"}}>
     {slides.map((p,i)=>{const active=i===index,discounted=hasDiscount(p),broken=Boolean(brokenImages[String(p.id)]),reviews=Number(p.review_count)||0,rating=Number(p.avg_rating)||0,description=String(p.description||"").trim();return (
      <article key={p.id} className={styles.slide} role="group" aria-roledescription="diapositive" aria-label={(i+1)+" sur "+count} inert={active?undefined:""}>
       <div className={styles.copy}><span className={styles.eyebrow}>{eyebrow(p)}</span><h3 className={styles.title}>{p.name}</h3>
        {description?<p className={styles.description}>{description}</p>:(p.category_name?<p className={styles.description}>{p.category_name}</p>:null)}
        <div className={styles.priceRow}>{discounted?<span className={styles.oldPrice}>{formatFcfa(p.compare_at_price)}</span>:null}<span className={styles.price}>{formatFcfa(p.price)}</span></div>
        <div className={styles.meta}>{p.shop_name?<span className={styles.shopName}>{p.shop_name}</span>:null}{reviews>0?<span className={styles.rating} aria-label={"Note "+rating.toFixed(1)+" sur 5"}><StarIcon size={13} aria-hidden="true"/>{rating.toFixed(1)} <span>({reviews})</span></span>:null}</div>
        <Link className={styles.cta} href={"/shop/"+p.id} tabIndex={active?0:-1}>Découvrir le produit <span aria-hidden="true">→</span></Link>
       </div>
       <div className={styles.visual}><div className={styles.visualGlow} aria-hidden="true"/><div className={styles.visualFrame}>
        {p.images?.[0]&&!broken?<Image src={p.images[0]} alt={p.name} fill className={styles.productImage} sizes="(max-width: 767px) 42vw, (max-width: 1200px) 38vw, 420px" priority={i===0} loading={i===0?undefined:"lazy"} onError={()=>setBrokenImages(s=>({...s,[String(p.id)]:true}))}/>:<div className={styles.imageFallback} aria-label="Image du produit indisponible"><KimoxaLogo size={42}/></div>}
       </div></div>
      </article>);})}
    </div>
   </div>
   {count>1?<div className={styles.controls}>
    <button type="button" className={styles.arrow} onClick={()=>goTo(index-1)} aria-label="Produit précédent"><ChevronLeftIcon size={18}/></button>
    <div className={styles.dots} aria-label="Choisir un produit">{slides.map((p,i)=><button key={p.id} type="button" className={i===index?styles.dotActive:styles.dot} onClick={()=>goTo(i)} aria-label={"Voir le produit "+(i+1)+" : "+p.name} aria-current={i===index?"true":undefined}/>)}</div>
    <button type="button" className={styles.arrow} onClick={()=>goTo(index+1)} aria-label="Produit suivant"><ChevronRightIcon size={18}/></button>
    <button type="button" className={styles.pauseButton} onClick={()=>setManualPause(v=>!v)} aria-pressed={manualPause} aria-label={manualPause?"Reprendre le défilement automatique":"Mettre en pause le défilement automatique"}>{manualPause?"Lire":"Pause"}</button>
   </div>:null}
  </section>
 );
}
