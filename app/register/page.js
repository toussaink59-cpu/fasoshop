"use client";

import { Suspense, useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import KimoxaLogo from "@/app/components/KimoxaLogo";
import PageReturnLink from "@/app/components/PageReturnLink";
import { COUNTRIES } from "@/lib/countries";
import { getRequiredLegalDocuments } from "@/lib/legal/documents.mjs";
import {
  ShoppingCartIcon, StoreIcon, LockIcon,
  ChevronRightIcon, UserIcon, MailIcon,
} from "@/app/components/Icons";

function getPasswordStrength(pwd) {
  if (!pwd) return 0;
  let score = 0;
  if (pwd.length >= 8) score++;
  if (pwd.length >= 12) score++;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
  if (/[0-9]/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;
  return Math.min(score, 4);
}

const STRENGTH_LABELS = ["", "Faible", "Moyen", "Bon", "Excellent"];
const STRENGTH_COLORS = ["", "#dc2626", "#f59e0b", "#16a34a", "#059669"];

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [role, setRole] = useState("buyer");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("+226 ");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [nationalityCode, setNationalityCode] = useState("BF");
  const [countryOfResidenceCode, setCountryOfResidenceCode] = useState("BF");
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [shopName, setShopName] = useState("");
  const [mainCategoryId, setMainCategoryId] = useState("");
  const [city, setCity] = useState("");
  const [sellerLegalType, setSellerLegalType] = useState("individual");
  const [sellerActivityStatus, setSellerActivityStatus] = useState("");
  const [businessLegalName, setBusinessLegalName] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [regulatedActivity, setRegulatedActivity] = useState(false);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const pwdStrength = getPasswordStrength(password);
  const pwdMatch = password && confirmPassword && password === confirmPassword;
  const pwdMismatch = confirmPassword && password !== confirmPassword;

  const maxDate = new Date();
  maxDate.setFullYear(maxDate.getFullYear() - 15);
  const maxDateStr = maxDate.toISOString().split("T")[0];

  useEffect(() => { if (searchParams.get("role") === "vendor") setRole("vendor"); }, [searchParams]);
  useEffect(() => {
    if (searchParams.get("error") === "google_signup_requires_terms") {
      setError("La création d’un compte Google nécessite d’abord l’acceptation des documents. Utilisez le formulaire ci-dessous.");
    }
  }, [searchParams]);
  useEffect(() => {
    fetch("/api/categories").then((r) => r.json()).then((d) => setCategories(d.categories || [])).catch(() => {});
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();

    // Verrou synchrone : empêche deux POST si le formulaire est soumis
    // deux fois avant que React ait pu réafficher le bouton désactivé.
    if (submittingRef.current) return;

    setError("");
    if (!agreeTerms) { setError("Vous devez accepter les conditions d'utilisation."); return; }
    if (password.length < 8) { setError("Le mot de passe doit contenir au moins 8 caractères."); return; }
    if (password !== confirmPassword) { setError("Les deux mots de passe ne correspondent pas."); return; }
    if (role === "vendor" && !shopName.trim()) { setError("Le nom de la boutique est requis."); return; }
    if (role === "vendor" && !sellerActivityStatus) { setError("Indiquez si votre activité de vente est professionnelle ou non professionnelle."); return; }
    if (role === "vendor" && sellerLegalType === "company" && (!businessLegalName.trim() || !businessAddress.trim())) { setError("La dénomination et l’adresse de l’entreprise sont requises."); return; }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName, lastName, email, password, confirmPassword, phone, role,
          dateOfBirth, nationalityCode, countryOfResidenceCode, agreeTerms,
          acceptedDocuments: getRequiredLegalDocuments(role).map(({ key, version }) => ({ key, version })),
          shopName: role === "vendor" ? shopName : undefined,
          mainCategoryId: role === "vendor" && mainCategoryId ? Number(mainCategoryId) : undefined,
          city: role === "vendor" ? city : undefined,
          sellerLegalType: role === "vendor" ? sellerLegalType : undefined,
          sellerActivityStatus: role === "vendor" ? sellerActivityStatus : undefined,
          businessLegalName: role === "vendor" && sellerLegalType === "company" ? businessLegalName : undefined,
          businessAddress: role === "vendor" && sellerLegalType === "company" ? businessAddress : undefined,
          regulatedActivity: role === "vendor" ? regulatedActivity : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Erreur lors de l'inscription.");
        return;
      }
      router.push("/verifier-email?statut=attente");
    } catch {
      setError("Impossible de contacter le serveur. Vérifiez votre connexion puis réessayez.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const inputStyle = {
    width: "100%", padding: "12px 14px",
    background: "#09090b", border: "1px solid #27272a",
    borderRadius: 10, color: "#fff", fontSize: "0.95rem",
    outline: "none", boxSizing: "border-box",
  };
  const labelStyle = { display: "block", marginBottom: 6, fontSize: "0.82rem", fontWeight: 600, color: "#a1a1aa" };

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #0a0a0a 0%, #1a1410 100%)",
      padding: "32px 16px 60px",
    }}>
      <div style={{
        maxWidth: 560, margin: "0 auto",
        background: "#18181b", borderRadius: 16,
        padding: "36px 32px",
        boxShadow: "0 20px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04)",
      }}>
        <PageReturnLink dark />

        <div style={{ textAlign: "center", marginBottom: 24, ["--ink-900"]: "#ffffff", ["--ink-800"]: "#ffffff" }}>
          <KimoxaLogo size={42} light />
        </div>

        <h1 style={{ margin: "0 0 8px", fontSize: "1.75rem", fontWeight: 700, color: "#fff", textAlign: "center", letterSpacing: "-0.02em" }}>
          Créer un compte
        </h1>
        <p style={{ margin: "0 0 24px", textAlign: "center", color: "#a1a1aa", fontSize: "0.95rem" }}>
          Rejoignez Kimoxa
        </p>

        <p style={{ margin: "0 0 24px", textAlign: "center", color: "#a1a1aa", fontSize: "0.82rem" }}>
          Pour créer un compte, utilisez le formulaire afin de prendre connaissance des documents et de les accepter.
        </p>

        {error && (
          <div style={{
            padding: "10px 14px", background: "rgba(239,68,68,0.1)",
            border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8,
            color: "#fca5a5", fontSize: "0.87rem", marginBottom: 20,
          }}>
            {error}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 24 }}>
          <button type="button" onClick={() => setRole("buyer")} style={{
            padding: "16px 12px",
            background: role === "buyer" ? "rgba(201,169,97,0.1)" : "#09090b",
            border: role === "buyer" ? "2px solid #c9a961" : "1px solid #27272a",
            borderRadius: 10, cursor: "pointer", textAlign: "left", color: "#fff",
          }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.95rem", color: role === "buyer" ? "#c9a961" : "#fff" }}>
              <ShoppingCartIcon size={18} /> Je veux acheter
            </strong>
            <span style={{ display: "block", marginTop: 4, fontSize: "0.78rem", color: "#a1a1aa" }}>
              Accès immédiat et gratuit
            </span>
          </button>
          <button type="button" onClick={() => setRole("vendor")} style={{
            padding: "16px 12px",
            background: role === "vendor" ? "rgba(201,169,97,0.1)" : "#09090b",
            border: role === "vendor" ? "2px solid #c9a961" : "1px solid #27272a",
            borderRadius: 10, cursor: "pointer", textAlign: "left", color: "#fff",
          }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.95rem", color: role === "vendor" ? "#c9a961" : "#fff" }}>
              <StoreIcon size={18} /> Je veux vendre
            </strong>
            <span style={{ display: "block", marginTop: 4, fontSize: "0.78rem", color: "#a1a1aa" }}>
              Boutique vérifiée, sans limite
            </span>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <h2 style={{ fontSize: "0.9rem", fontWeight: 700, color: "#c9a961", margin: "0 0 16px", display: "flex", alignItems: "center", gap: 8, letterSpacing: "0.02em" }}>
            <UserIcon size={16} /> Mon profil
          </h2>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div><label htmlFor="r-firstname" style={labelStyle}>Prénom *</label><input id="r-firstname" required value={firstName} onChange={(e) => setFirstName(e.target.value)} style={inputStyle} /></div>
            <div><label htmlFor="r-lastname" style={labelStyle}>Nom *</label><input id="r-lastname" required value={lastName} onChange={(e) => setLastName(e.target.value)} style={inputStyle} /></div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label htmlFor="r-email" style={labelStyle}>Email *</label>
            <div style={{ position: "relative" }}>
              <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#71717a", display: "flex" }}><MailIcon size={16} /></span>
              <input id="r-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={{ ...inputStyle, paddingLeft: 40 }} />
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label htmlFor="r-phone" style={labelStyle}>Téléphone *</label>
            <div style={{ position: "relative" }}>
                            <input id="r-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} style={inputStyle} />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12, marginBottom: 24 }}>
            <div><label htmlFor="r-dob" style={labelStyle}>Naissance *</label><input id="r-dob" type="date" required max={maxDateStr} value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} style={{ ...inputStyle, padding: "10px 12px" }} /></div>
            <div><label htmlFor="r-nationality" style={labelStyle}>Nationalité *</label><select id="r-nationality" required value={nationalityCode} onChange={(e) => setNationalityCode(e.target.value)} style={inputStyle}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></div>
            <div><label htmlFor="r-country" style={labelStyle}>Résidence *</label><select id="r-country" required value={countryOfResidenceCode} onChange={(e) => setCountryOfResidenceCode(e.target.value)} style={inputStyle}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></div>
          </div>

          <h2 style={{ fontSize: "0.9rem", fontWeight: 700, color: "#c9a961", margin: "0 0 16px", display: "flex", alignItems: "center", gap: 8, letterSpacing: "0.02em" }}>
            <LockIcon size={16} /> Sécurité
          </h2>

          <div style={{ marginBottom: 12 }}>
            <label htmlFor="r-password" style={labelStyle}>Mot de passe *</label>
            <input id="r-password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8 caractères minimum" style={inputStyle} />
            {password && (
              <div style={{ marginTop: 8 }}>
                <div style={{ display: "flex", gap: 4, marginBottom: 4 }}>
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= pwdStrength ? STRENGTH_COLORS[pwdStrength] : "#27272a", transition: "background 0.2s" }} />
                  ))}
                </div>
                <small style={{ color: STRENGTH_COLORS[pwdStrength], fontSize: "0.75rem", fontWeight: 600 }}>
                  Force : {STRENGTH_LABELS[pwdStrength]}
                </small>
              </div>
            )}
          </div>

          <div style={{ marginBottom: 24 }}>
            <label htmlFor="r-password-confirm" style={labelStyle}>Confirmer *</label>
            <input id="r-password-confirm" type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} style={{ ...inputStyle, borderColor: pwdMismatch ? "#dc2626" : pwdMatch ? "#16a34a" : "#27272a" }} />
            {pwdMatch && <small style={{ color: "#16a34a", fontSize: "0.75rem", marginTop: 4, display: "block" }}>✓ Les mots de passe correspondent</small>}
            {pwdMismatch && <small style={{ color: "#dc2626", fontSize: "0.75rem", marginTop: 4, display: "block" }}>✗ Les mots de passe ne correspondent pas</small>}
          </div>

          {role === "vendor" && (
            <>
              <h2 style={{ fontSize: "0.9rem", fontWeight: 700, color: "#c9a961", margin: "0 0 8px", display: "flex", alignItems: "center", gap: 8, letterSpacing: "0.02em" }}>
                <StoreIcon size={16} /> Ma boutique
              </h2>
              <p style={{ fontSize: "0.82rem", color: "#a1a1aa", margin: "0 0 16px", lineHeight: 1.6, padding: "10px 12px", background: "#09090b", borderRadius: 8, border: "1px solid #27272a" }}>
                Votre boutique est créée immédiatement. Vous déclarez votre statut et votre activité ; les justificatifs professionnels ne sont demandés qu'au vendeur concerné, selon son statut et les règles applicables. Vous n'avez pas à préparer les dossiers des futurs vendeurs.
              </p>
              <div style={{ marginBottom: 12 }}>
                <label htmlFor="r-shop-name" style={labelStyle}>Nom de la boutique *</label>
                <input id="r-shop-name" required value={shopName} onChange={(e) => setShopName(e.target.value)} style={inputStyle} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 24 }}>
                <div><label htmlFor="r-shop-city" style={labelStyle}>Ville</label><input id="r-shop-city" value={city} onChange={(e) => setCity(e.target.value)} style={inputStyle} /></div>
                <div><label htmlFor="r-shop-category" style={labelStyle}>Catégorie principale</label><select id="r-shop-category" value={mainCategoryId} onChange={(e) => setMainCategoryId(e.target.value)} style={inputStyle}><option value="">Sélectionner...</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}</select></div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                <div>
                  <label htmlFor="r-seller-legal-type" style={labelStyle}>Titulaire de la boutique *</label>
                  <select id="r-seller-legal-type" required value={sellerLegalType} onChange={(e) => setSellerLegalType(e.target.value)} style={inputStyle}>
                    <option value="individual">Personne physique</option>
                    <option value="company">Entreprise / personne morale</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="r-seller-activity" style={labelStyle}>Nature de l'activité *</label>
                  <select id="r-seller-activity" required value={sellerActivityStatus} onChange={(e) => setSellerActivityStatus(e.target.value)} style={inputStyle}>
                    <option value="">Sélectionner...</option>
                    <option value="non_professional">Vente non professionnelle / occasionnelle</option>
                    <option value="professional">Activité professionnelle</option>
                  </select>
                </div>
              </div>
              {sellerLegalType === "company" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div><label htmlFor="r-business-legal-name" style={labelStyle}>Dénomination de l'entreprise *</label><input id="r-business-legal-name" required value={businessLegalName} onChange={(e) => setBusinessLegalName(e.target.value)} style={inputStyle} /></div>
                  <div><label htmlFor="r-business-address" style={labelStyle}>Adresse du siège / établissement *</label><input id="r-business-address" required value={businessAddress} onChange={(e) => setBusinessAddress(e.target.value)} style={inputStyle} /></div>
                </div>
              )}
              <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 16, color: "#a1a1aa", fontSize: "0.82rem", lineHeight: 1.5 }}>
                <input type="checkbox" checked={regulatedActivity} onChange={(e) => setRegulatedActivity(e.target.checked)} style={{ marginTop: 3, accentColor: "#c9a961" }} />
                <span>Je déclare que les produits ou services de ma boutique peuvent relever d'une activité réglementée ou nécessiter une autorisation. Kimoxa pourra demander le justificatif correspondant avant l'activation de la catégorie concernée.</span>
              </label>
            </>
          )}

          <label className="checkbox-row" style={{
            padding: "12px 14px", background: "#09090b",
            border: "1px solid #27272a", borderRadius: 10,
            marginBottom: 20, fontSize: "0.85rem", color: "#a1a1aa", lineHeight: 1.5,
          }}>
            <input type="checkbox" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} required style={{ accentColor: "#c9a961" }} />
            <span>J'ai lu et j'accepte les <Link href="/cgu" target="_blank" style={{ color: "#c9a961" }}>CGU</Link>, les <Link href="/cgv" target="_blank" style={{ color: "#c9a961" }}>CGV</Link> et la <Link href="/politique-confidentialite" target="_blank" style={{ color: "#c9a961" }}>politique de confidentialité</Link>{role === "vendor" && <> ainsi que les <Link href="/conditions-financieres-vendeur" target="_blank" style={{ color: "#c9a961" }}>conditions financières vendeur</Link></>} de Kimoxa. *</span>
          </label>

          <button type="submit" disabled={submitting} style={{
            width: "100%", padding: "13px 16px",
            background: "linear-gradient(135deg, #c9a961 0%, #a88941 100%)",
            color: "#0a0a0a", border: "none", borderRadius: 10,
            fontSize: "0.95rem", fontWeight: 700,
            cursor: submitting ? "not-allowed" : "pointer",
            letterSpacing: "0.01em", boxShadow: "0 4px 14px rgba(201,169,97,0.3)",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}>
            {submitting ? "Création en cours..." : (<>{role === "vendor" ? "Ouvrir ma boutique" : "Créer mon compte"}<ChevronRightIcon size={16} /></>)}
          </button>
        </form>

        <p style={{ textAlign: "center", marginTop: 24, fontSize: "0.9rem", color: "#a1a1aa" }}>
          Déjà inscrit ? <Link href="/login" style={{ color: "#c9a961", fontWeight: 600, textDecoration: "none" }}>Se connecter</Link>
        </p>

        <p style={{ textAlign: "center", marginTop: 20, fontSize: "0.75rem", color: "#a1a1aa", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <LockIcon size={11} /> Inscription sécurisée SSL — Données protégées
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#0a0a0a", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>Chargement...</div>}>
      <RegisterForm />
    </Suspense>
  );
}
