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
    <div className="register-page">
      <main className="register-layout">
        <aside className="register-aside">
          <Link href="/" className="register-back">← Retour à l'accueil</Link>

          <div className="register-brand">
            <KimoxaLogo size={44} />
          </div>

          <div className="register-aside-copy">
            <span className="register-kicker">LE COMMERCE QUI NOUS RAPPROCHE</span>
            <h1>Achetez ici.<br />Vendez plus loin.</h1>
            <p>Une seule plateforme pour découvrir les boutiques, soutenir les vendeurs et faire grandir vos activités.</p>
          </div>

          <div className="register-art" aria-hidden="true">
            <div className="register-art-ring register-art-ring-one" />
            <div className="register-art-ring register-art-ring-two" />
            <div className="register-art-center">
              <span className="register-art-mark">K</span>
              <span className="register-art-caption">KIMOXA</span>
            </div>
            <span className="register-art-dot register-art-dot-one" />
            <span className="register-art-dot register-art-dot-two" />
          </div>

          <div className="register-aside-foot">
            <span className="register-foot-line" />
            <p>Le meilleur du commerce local, réuni au même endroit.</p>
          </div>
        </aside>

        <section className="register-form-panel">
          <div className="register-form-heading">
            <span className="register-kicker">VOTRE ESPACE COMMENCE ICI</span>
            <h2>Créer votre compte</h2>
            <p>Quelques informations suffisent pour rejoindre Kimoxa.</p>
          </div>

          {error && (
            <div className="register-error" role="alert">
              {error}
            </div>
          )}

          <div className="register-role-picker" aria-label="Type de compte">
            <button
              type="button"
              onClick={() => setRole("buyer")}
              className={role === "buyer" ? "register-role-card is-active" : "register-role-card"}
              aria-pressed={role === "buyer"}
            >
              <span className="register-role-icon"><ShoppingCartIcon size={19} /></span>
              <span className="register-role-copy">
                <strong>Je veux acheter</strong>
                <small>Découvrir et commander</small>
              </span>
              <span className="register-role-check" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setRole("vendor")}
              className={role === "vendor" ? "register-role-card is-active" : "register-role-card"}
              aria-pressed={role === "vendor"}
            >
              <span className="register-role-icon"><StoreIcon size={19} /></span>
              <span className="register-role-copy">
                <strong>Je veux vendre</strong>
                <small>Ouvrir et gérer ma boutique</small>
              </span>
              <span className="register-role-check" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="register-form">
            <section className="register-form-section">
              <div className="register-section-heading">
                <span className="register-section-number">01</span>
                <div>
                  <h3>Vos informations</h3>
                  <p>Pour vous identifier sur la plateforme.</p>
                </div>
              </div>

              <div className="register-field-grid">
                <div className="register-field">
                  <label htmlFor="r-firstname">Prénom <span>*</span></label>
                  <input id="r-firstname" required autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="register-input" placeholder="Votre prénom" />
                </div>
                <div className="register-field">
                  <label htmlFor="r-lastname">Nom <span>*</span></label>
                  <input id="r-lastname" required autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} className="register-input" placeholder="Votre nom" />
                </div>
                <div className="register-field register-field-wide">
                  <label htmlFor="r-email">Adresse e-mail <span>*</span></label>
                  <input id="r-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="register-input" placeholder="exemple@domaine.com" />
                </div>
                <div className="register-field register-field-wide">
                  <label htmlFor="r-phone">Téléphone <span>*</span></label>
                  <input id="r-phone" type="tel" required autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="register-input" placeholder="+226 00 00 00 00" />
                </div>
                <div className="register-field">
                  <label htmlFor="r-dob">Date de naissance <span>*</span></label>
                  <input id="r-dob" type="date" required max={maxDateStr} value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className="register-input" />
                </div>
                <div className="register-field">
                  <label htmlFor="r-nationality">Nationalité <span>*</span></label>
                  <select id="r-nationality" required value={nationalityCode} onChange={(e) => setNationalityCode(e.target.value)} className="register-input">
                    {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                  </select>
                </div>
                <div className="register-field register-field-wide">
                  <label htmlFor="r-country">Pays de résidence <span>*</span></label>
                  <select id="r-country" required value={countryOfResidenceCode} onChange={(e) => setCountryOfResidenceCode(e.target.value)} className="register-input">
                    {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                  </select>
                </div>
              </div>
            </section>

            <section className="register-form-section">
              <div className="register-section-heading">
                <span className="register-section-number">02</span>
                <div>
                  <h3>Sécurisez votre compte</h3>
                  <p>Choisissez un mot de passe personnel.</p>
                </div>
              </div>

              <div className="register-field-grid">
                <div className="register-field">
                  <label htmlFor="r-password">Mot de passe <span>*</span></label>
                  <input id="r-password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8 caractères minimum" className="register-input" />
                  {password && (
                    <div className="register-password-strength">
                      <div className="register-strength-bars">
                        {[1, 2, 3, 4].map((i) => (
                          <span key={i} className={i <= pwdStrength ? "is-filled" : ""} />
                        ))}
                      </div>
                      <small>Force : <strong className={"register-strength-label level-" + pwdStrength}>{STRENGTH_LABELS[pwdStrength]}</strong></small>
                    </div>
                  )}
                </div>
                <div className="register-field">
                  <label htmlFor="r-password-confirm">Confirmer le mot de passe <span>*</span></label>
                  <input id="r-password-confirm" type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={pwdMismatch ? "register-input is-invalid" : pwdMatch ? "register-input is-valid" : "register-input"} placeholder="Répétez le mot de passe" />
                  {pwdMatch && <small className="register-field-feedback is-success">Les mots de passe correspondent.</small>}
                  {pwdMismatch && <small className="register-field-feedback is-error">Les mots de passe ne correspondent pas.</small>}
                </div>
              </div>
            </section>

            {role === "vendor" && (
              <section className="register-form-section register-vendor-section">
                <div className="register-section-heading">
                  <span className="register-section-number">03</span>
                  <div>
                    <h3>Votre boutique</h3>
                    <p>Présentez votre activité en quelques mots.</p>
                  </div>
                </div>

                <p className="register-vendor-note">
                  Déclarez votre profil et votre activité. Des justificatifs complémentaires pourront être demandés si les règles applicables l'exigent.
                </p>

                <div className="register-field-grid">
                  <div className="register-field register-field-wide">
                    <label htmlFor="r-shop-name">Nom de la boutique <span>*</span></label>
                    <input id="r-shop-name" required value={shopName} onChange={(e) => setShopName(e.target.value)} className="register-input" placeholder="Le nom de votre boutique" />
                  </div>
                  <div className="register-field">
                    <label htmlFor="r-shop-city">Ville</label>
                    <input id="r-shop-city" value={city} onChange={(e) => setCity(e.target.value)} className="register-input" placeholder="Votre ville" />
                  </div>
                  <div className="register-field">
                    <label htmlFor="r-shop-category">Catégorie principale</label>
                    <select id="r-shop-category" value={mainCategoryId} onChange={(e) => setMainCategoryId(e.target.value)} className="register-input">
                      <option value="">Sélectionner une catégorie</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
                    </select>
                  </div>
                  <div className="register-field">
                    <label htmlFor="r-seller-legal-type">Titulaire de la boutique <span>*</span></label>
                    <select id="r-seller-legal-type" required value={sellerLegalType} onChange={(e) => setSellerLegalType(e.target.value)} className="register-input">
                      <option value="individual">Personne physique</option>
                      <option value="company">Entreprise / personne morale</option>
                    </select>
                  </div>
                  <div className="register-field">
                    <label htmlFor="r-seller-activity">Nature de l'activité <span>*</span></label>
                    <select id="r-seller-activity" required value={sellerActivityStatus} onChange={(e) => setSellerActivityStatus(e.target.value)} className="register-input">
                      <option value="">Sélectionner</option>
                      <option value="non_professional">Vente non professionnelle / occasionnelle</option>
                      <option value="professional">Activité professionnelle</option>
                    </select>
                  </div>
                  {sellerLegalType === "company" && (
                    <>
                      <div className="register-field">
                        <label htmlFor="r-business-legal-name">Dénomination de l'entreprise <span>*</span></label>
                        <input id="r-business-legal-name" required value={businessLegalName} onChange={(e) => setBusinessLegalName(e.target.value)} className="register-input" placeholder="Nom légal de l'entreprise" />
                      </div>
                      <div className="register-field">
                        <label htmlFor="r-business-address">Adresse du siège / établissement <span>*</span></label>
                        <input id="r-business-address" required value={businessAddress} onChange={(e) => setBusinessAddress(e.target.value)} className="register-input" placeholder="Adresse complète" />
                      </div>
                    </>
                  )}
                  <label className="register-regulated-field register-field-wide">
                    <input type="checkbox" checked={regulatedActivity} onChange={(e) => setRegulatedActivity(e.target.checked)} />
                    <span className="register-custom-checkbox" aria-hidden="true" />
                    <span className="register-regulated-copy">
                      <strong>Activité réglementée</strong>
                      <small>Mes produits ou services peuvent nécessiter une autorisation particulière.</small>
                    </span>
                  </label>
                </div>
              </section>
            )}

            <label className="register-terms">
              <input type="checkbox" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} required />
              <span className="register-custom-checkbox" aria-hidden="true" />
              <span className="register-terms-copy">
                J'ai lu et j'accepte les <Link href="/cgu" target="_blank">CGU</Link>, les <Link href="/cgv" target="_blank">CGV</Link> et la <Link href="/politique-confidentialite" target="_blank">politique de confidentialité</Link>{role === "vendor" && <> ainsi que les <Link href="/conditions-financieres-vendeur" target="_blank">conditions financières vendeur</Link></>} de Kimoxa.
              </span>
            </label>

            <button type="submit" disabled={submitting} className="register-submit">
              {submitting ? "Création en cours..." : (<>{role === "vendor" ? "Ouvrir ma boutique" : "Créer mon compte"}<ChevronRightIcon size={18} /></>)}
            </button>
          </form>

          <div className="register-login">
            Déjà inscrit ? <Link href="/login">Se connecter</Link>
          </div>
          <div className="register-security-note">
            <LockIcon size={14} />
            <span>Vos informations sont utilisées pour gérer votre compte Kimoxa.</span>
          </div>
        </section>
      </main>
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
