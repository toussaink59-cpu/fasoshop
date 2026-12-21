"use client";
import {useState,useEffect,useRef} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import * as Sentry from "@sentry/nextjs";
import {getCart,cartCount} from "@/lib/cart";
import SideMenu from "@/app/components/SideMenu";
import SearchBar from "@/app/components/SearchBar";
import KimoxaLogo from "@/app/components/KimoxaLogo";
import NotificationBell from "@/app/components/NotificationBell";
import {MenuIcon,UserIcon,ShoppingCartIcon,HeartIcon,SettingsIcon} from "@/app/components/Icons";
export default function SiteHeader({initialUser,categories=[],searchValue="",homeLayout=false,showFilterButton=false}){
 const router=useRouter(),[user,setUser]=useState(initialUser),[menuOpen,setMenuOpen]=useState(false),[cartCountValue,setCartCountValue]=useState(0),hamburgerRef=useRef(null);
 function closeMenu(){setMenuOpen(false);hamburgerRef.current?.focus();}
 useEffect(()=>{Sentry.setUser(user?.id ? { id: String(user.id) } : null);},[user?.id]);
 useEffect(()=>{const update=()=>setCartCountValue(cartCount(getCart()));update();window.addEventListener("fasoshop-cart-updated",update);return()=>window.removeEventListener("fasoshop-cart-updated",update);},[]);
 function accountLink(){if(!user)return"/login";if(user.role==="vendor")return"/vendor/dashboard";if(user.role==="admin")return"/admin/dashboard";return"/account";}
 async function handleDesktopLogout(){await fetch("/api/auth/logout",{method:"POST"});setUser(null);router.push("/");}
 return <>
  <header className={homeLayout?"site-header site-header-home":"site-header"}>
   <div className="site-header-row">
    {homeLayout?<button className="site-header-icon-btn site-header-hamburger" onClick={()=>setMenuOpen(true)} aria-label="Ouvrir le menu" aria-expanded={menuOpen} aria-haspopup="dialog" ref={hamburgerRef}><MenuIcon size={22}/></button>:null}
    <Link href="/" className="site-header-logo" aria-label="Kimoxa — accueil"><KimoxaLogo light={homeLayout} size={24}/></Link>
    {!homeLayout?<div className="site-header-search-compact"><SearchBar initialValue={searchValue}/></div>:null}
    <div className="site-header-desktop-actions"><Link href="/devenir-vendeur" className="btn-header-link">Devenir vendeur</Link><Link href="/favoris" className="btn-header-link"><HeartIcon size={16} style={{marginRight:6}}/>Favoris</Link>
     {user?<><Link href={accountLink()} className="btn-header-link"><UserIcon size={16} style={{marginRight:6}}/>Bonjour, {user.full_name?.split(" ")[0]}</Link><button className="btn-header-link" onClick={handleDesktopLogout}>Déconnexion</button></>:<Link href="/login" className="btn-header-link"><UserIcon size={16} style={{marginRight:6}}/>Compte</Link>}
    </div>
    <div className="site-header-actions">
     {!homeLayout?<button className="site-header-icon-btn site-header-hamburger" onClick={()=>setMenuOpen(true)} aria-label="Ouvrir le menu" aria-expanded={menuOpen} aria-haspopup="dialog" ref={hamburgerRef}><MenuIcon size={22}/></button>:<NotificationBell placement="inline"/>}
     {!homeLayout ? <>
      <Link href={accountLink()} className="site-header-icon-btn site-header-account" aria-label="Compte"><UserIcon size={22}/></Link>
      <Link href="/favoris" className="site-header-icon-btn site-header-favoris-mobile" aria-label="Favoris"><HeartIcon size={22}/></Link>
     </> : null}
     <Link href="/cart" className="site-header-icon-btn" aria-label="Panier"><ShoppingCartIcon size={22}/>{cartCountValue>0?<span className="site-header-badge">{cartCountValue>9?"9+":cartCountValue}</span>:null}</Link>
    </div>
   </div>
   {homeLayout&&showFilterButton?<div className="site-header-search-row site-header-home-search"><SearchBar initialValue={searchValue}/><Link href="/shop?openFilters=1" className="home-filter-button" aria-label="Ouvrir les filtres du catalogue"><SettingsIcon size={21}/></Link></div>:null}
  </header>
  <SideMenu open={menuOpen} onClose={closeMenu} user={user} categories={categories} onLogout={()=>setUser(null)}/>
 </>;
}
