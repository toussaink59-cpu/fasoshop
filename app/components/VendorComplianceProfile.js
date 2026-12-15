"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const DOCUMENT_LABELS = {
  identity: "Pièce d'identité",
  business_registration: "Immatriculation / RCCM",
  tax_registration: "Identification fiscale / IFU",
  activity_authorization: "Autorisation professionnelle",
  other: "Autre justificatif",
};
const DOCUMENT_STATUS = {
  pending: "En attente de vérification",
  approved: "Vérifié",
  rejected: "À remplacer",
  superseded: "Remplacé",
  legacy: "Ancien dossier",
};

function profileFromShop(shop = {}) {
  return {
    legalEntityType: shop.legal_entity_type || "individual",
    activityNature: shop.activity_nature || "to_review",
    activityDescription: shop.activity_description || "",
    businessName: shop.business_name || "",
    businessAddress: shop.business_address || "",
    isRegulatedActivity: shop.is_regulated_activity === true,
    regulatedActivityDetails: shop.regulated_activity_details || "",
    rccmNumber: shop.rccm_number || "",
    ifuNumber: shop.ifu_number || "",
    professionalAuthorizationType: shop.professional_authorization_type || "",
    professionalAuthorizationNumber: shop.professional_authorization_number || "",
    professionalAuthorizationExpiresAt: shop.professional_authorization_expires_at
      ? String(shop.professional_authorization_expires_at).slice(0, 10)
      : "",
    publicSellerInformationAcknowledged: shop.public_seller_information_acknowledged === true,
  };
}

export default function VendorComplianceProfile({ initialShop, onShopUpdated }) {
  const [form, setForm] = useState(() => profileFromShop(initialShop));
  const [documents, setDocuments] = useState([]);
  const [documentType, setDocumentType] = useState("identity");
  const [identityType, setIdentityType] = useState("cni");
  const [documentNumber, setDocumentNumber] = useState("");
  const [file, setFile] = useState(null);
  const fileInputRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setForm(profileFromShop(initialShop));
    setDocumentNumber("");
  }, [initialShop]);

  const identityStatus = initialShop?.identity_verification_status || "not_started";
  const identityStatusLabel = useMemo(() => ({
    not_started: "Informations à compléter",
    pending: "Dossier en cours de vérification",
    needs_information: "Informations complémentaires demandées",
    verified: "Profil vérifié",
    restricted: "Vérification complémentaire nécessaire",
    rejected: "Dossier à corriger",
    legacy_review: "Ancien dossier à examiner",
  }[identityStatus] || "Statut à vérifier"), [identityStatus]);

  useEffect(() => {
    let active = true;
    fetch("/api/vendor/shop/documents", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Impossible de charger les justificatifs.");
        if (active) setDocuments(data.documents || []);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || "Impossible de charger les justificatifs.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  async function saveProfile(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/vendor/shop/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible d'enregistrer le profil.");
      const refreshed = await fetch("/api/vendor/shop", { cache: "no-store" }).then((result) => result.json());
      if (refreshed.shop && onShopUpdated) onShopUpdated(refreshed.shop);
      setSuccess("Votre profil professionnel a été enregistré.");
    } catch (err) {
      setError(err.message || "Une erreur est survenue.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadDocument(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!file) {
      setError("Sélectionnez une image à envoyer.");
      return;
    }
    if (documentType === "identity" && !documentNumber.trim()) {
      setError("Le numéro de la pièce d'identité est requis.");
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("documentType", documentType);
      if (documentType === "identity") {
        formData.append("identityType", identityType);
        formData.append("documentNumber", documentNumber.trim());
      }
      const response = await fetch("/api/vendor/shop/documents", { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible d'envoyer le justificatif.");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      const documentsResponse = await fetch("/api/vendor/shop/documents", { cache: "no-store" });
      const documentsData = await documentsResponse.json();
      if (documentsResponse.ok) setDocuments(documentsData.documents || []);
      const refreshedShop = await fetch("/api/vendor/shop", { cache: "no-store" }).then((result) => result.json());
      if (refreshedShop.shop && onShopUpdated) onShopUpdated(refreshedShop.shop);
      setSuccess("Justificatif transmis dans l'espace privé. Il reste à vérifier par Kimoxa.");
    } catch (err) {
      setError(err.message || "Une erreur est survenue.");
    } finally {
      setUploading(false);
    }
  }

  const inputStyle = { width: "100%", marginTop: 5 };
  const cardStyle = {
    background: "var(--surface, #fff)",
    border: "1px solid var(--border, #e5e0d8)",
    borderRadius: 12,
    padding: 18,
    minWidth: 0,
  };

  return (
    <section className="vendor-setting-card" style={{ gridColumn: "1 / -1" }}>
      <div className="vendor-setting-header">
        <span className="vendor-setting-icon" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, borderRadius: 8, background: "var(--cream-100, #f5f0e8)", fontSize: 20 }}>♧</span>
        <h3>Profil professionnel et justificatifs</h3>
      </div>
      <p className="vendor-setting-desc">
        Ces informations permettent d'identifier votre boutique et de déterminer les justificatifs adaptés à votre situation.
        Les informations professionnelles utiles peuvent être affichées aux acheteurs sur la vitrine et au moment de la commande.
        Les pièces d'identité et images de justificatifs restent privées et ne sont jamais affichées publiquement.
      </p>
      <div style={{ ...cardStyle, marginBottom: 16 }}>
        <strong>État du dossier : {identityStatusLabel}</strong>
        <p className="vendor-setting-hint" style={{ marginBottom: 0 }}>
          « Vendeur indépendant » ne signifie pas nécessairement « vendeur non professionnel ». Déclarez séparément la nature réelle de votre activité.
        </p>
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {success && <div className="success-box" role="status">{success}</div>}

      <form onSubmit={saveProfile} style={{ display: "grid", gap: 14 }}>
        <div className="vendor-form-row">
          <div>
            <label htmlFor="vendor-legal-entity">Titulaire de la boutique</label>
            <select id="vendor-legal-entity" value={form.legalEntityType} onChange={(e) => update("legalEntityType", e.target.value)} style={inputStyle}>
              <option value="individual">Personne physique</option>
              <option value="company">Entreprise / personne morale</option>
            </select>
          </div>
          <div>
            <label htmlFor="vendor-activity-nature">Nature de l'activité</label>
            <select id="vendor-activity-nature" value={form.activityNature} onChange={(e) => update("activityNature", e.target.value)} style={inputStyle}>
              <option value="to_review">À déterminer avec Kimoxa</option>
              <option value="non_professional">Vente non professionnelle</option>
              <option value="professional">Activité professionnelle</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="vendor-activity-description">Décrivez votre activité</label>
          <textarea id="vendor-activity-description" required minLength={10} maxLength={1500} rows={3} value={form.activityDescription} onChange={(e) => update("activityDescription", e.target.value)} placeholder="Ex. : vente de vêtements, fabrication artisanale, commerce de produits alimentaires…" style={inputStyle} />
        </div>

        <div className="vendor-form-row">
          <div>
            <label htmlFor="vendor-business-name">Nom commercial ou raison sociale (si applicable)</label>
            <input id="vendor-business-name" maxLength={200} value={form.businessName} onChange={(e) => update("businessName", e.target.value)} placeholder="Nom de votre activité" style={inputStyle} />
          </div>
          <div>
            <label htmlFor="vendor-business-address">Adresse ou localisation de l'activité</label>
            <input id="vendor-business-address" required maxLength={500} value={form.businessAddress} onChange={(e) => update("businessAddress", e.target.value)} placeholder="Quartier, ville, adresse…" style={inputStyle} />
          </div>
        </div>

        <div className="vendor-form-row">
          <div>
            <label htmlFor="vendor-rccm">RCCM / immatriculation (si applicable)</label>
            <input id="vendor-rccm" maxLength={100} value={form.rccmNumber} onChange={(e) => update("rccmNumber", e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label htmlFor="vendor-ifu">IFU (si applicable)</label>
            <input id="vendor-ifu" maxLength={100} value={form.ifuNumber} onChange={(e) => update("ifuNumber", e.target.value)} style={inputStyle} />
          </div>
        </div>

        <label style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <input type="checkbox" checked={form.isRegulatedActivity} onChange={(e) => update("isRegulatedActivity", e.target.checked)} />
          Mon activité ou certains produits nécessitent une autorisation, un agrément ou un titre professionnel.
        </label>
        {form.isRegulatedActivity && (
          <>
            <div>
              <label htmlFor="vendor-regulated-details">Précisez l'activité ou les produits concernés</label>
              <textarea id="vendor-regulated-details" required rows={2} maxLength={800} value={form.regulatedActivityDetails} onChange={(e) => update("regulatedActivityDetails", e.target.value)} style={inputStyle} />
            </div>
            <div className="vendor-form-row">
              <div>
                <label htmlFor="vendor-auth-type">Type d'autorisation</label>
                <input id="vendor-auth-type" maxLength={120} value={form.professionalAuthorizationType} onChange={(e) => update("professionalAuthorizationType", e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label htmlFor="vendor-auth-number">Numéro d'autorisation</label>
                <input id="vendor-auth-number" maxLength={120} value={form.professionalAuthorizationNumber} onChange={(e) => update("professionalAuthorizationNumber", e.target.value)} style={inputStyle} />
              </div>
            </div>
            <div style={{ maxWidth: 320 }}>
              <label htmlFor="vendor-auth-expiry">Date d'expiration (si applicable)</label>
              <input id="vendor-auth-expiry" type="date" value={form.professionalAuthorizationExpiresAt} onChange={(e) => update("professionalAuthorizationExpiresAt", e.target.value)} style={inputStyle} />
            </div>
          </>
        )}

        <label htmlFor="vendor-public-information-ack" style={{ display: "flex", alignItems: "flex-start", gap: 10, border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}>
          <input
            id="vendor-public-information-ack"
            type="checkbox"
            required
            checked={form.publicSellerInformationAcknowledged}
            onChange={(e) => update("publicSellerInformationAcknowledged", e.target.checked)}
            style={{ marginTop: 4 }}
          />
          <span style={{ fontSize: "0.88rem" }}>
            Je reconnais que les informations nécessaires à l'identification de ma boutique — mon nom de vendeur, le nom commercial, la nature de l'activité, la localisation et les identifiants professionnels applicables — pourront être consultées par les acheteurs sur la vitrine et au moment de la commande. Les pièces justificatives restent privées.
          </span>
        </label>

        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer mon profil professionnel"}
        </button>
      </form>

      <div style={{ borderTop: "1px solid var(--border, #e5e0d8)", margin: "22px 0" }} />

      <h4 style={{ marginBottom: 6 }}>Transmettre un justificatif</h4>
      <p className="vendor-setting-hint">
        N'envoyez que les pièces pertinentes à votre statut ou à l'activité déclarée. Pièce d'identité : JPG, PNG ou WEBP. Justificatifs professionnels : JPG, PNG, WEBP ou PDF. 5 Mo maximum.
      </p>
      <form onSubmit={uploadDocument} style={{ display: "grid", gap: 12 }}>
        <div className="vendor-form-row">
          <div>
            <label htmlFor="vendor-document-type">Type de justificatif</label>
            <select id="vendor-document-type" value={documentType} onChange={(e) => setDocumentType(e.target.value)} style={inputStyle}>
              <option value="identity">Pièce d'identité</option>
              <option value="business_registration">Immatriculation / RCCM</option>
              <option value="tax_registration">IFU / identification fiscale</option>
              <option value="activity_authorization">Autorisation professionnelle</option>
              <option value="other">Autre justificatif demandé</option>
            </select>
          </div>
          {documentType === "identity" && (
            <div>
              <label htmlFor="vendor-identity-type">Type de pièce</label>
              <select id="vendor-identity-type" value={identityType} onChange={(e) => setIdentityType(e.target.value)} style={inputStyle}>
                <option value="cni">CNI</option>
                <option value="passeport">Passeport</option>
                <option value="permis">Permis de conduire</option>
              </select>
            </div>
          )}
        </div>
        {documentType === "identity" && (
          <div style={{ maxWidth: 420 }}>
            <label htmlFor="vendor-identity-number">Numéro de la pièce</label>
            <input id="vendor-identity-number" required maxLength={100} value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} style={inputStyle} />
          </div>
        )}
        <div>
          <label htmlFor="vendor-verification-file">Fichier justificatif</label>
          <input ref={fileInputRef} id="vendor-verification-file" type="file" accept={documentType === "identity" ? "image/jpeg,image/png,image/webp" : "image/jpeg,image/png,image/webp,application/pdf"} required onChange={(e) => setFile(e.target.files?.[0] || null)} style={inputStyle} />
          {file && <p className="vendor-setting-hint">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} Mo</p>}
        </div>
        <button type="submit" className="btn btn-primary" disabled={uploading || loading}>
          {uploading ? "Envoi sécurisé…" : "Envoyer le justificatif"}
        </button>
      </form>

      <div style={{ marginTop: 20 }}>
        <strong>Justificatifs transmis</strong>
        {loading ? <p className="vendor-setting-hint">Chargement…</p> : documents.length === 0 ? (
          <p className="vendor-setting-hint">Aucun justificatif transmis dans le nouveau registre.</p>
        ) : (
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {documents.map((doc) => (
              <div key={doc.id} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, border: "1px solid var(--border, #e5e0d8)", borderRadius: 8, padding: 10 }}>
                <span>{doc.document_type === "identity" ? (doc.document_subtype === "passeport" ? "Passeport" : doc.document_subtype === "permis" ? "Permis de conduire" : "CNI") : DOCUMENT_LABELS[doc.document_type] || doc.document_type}</span>
                <span style={{ color: "var(--ink-500, #666)", fontSize: "0.85rem" }}>
                  {DOCUMENT_STATUS[doc.status] || doc.status} · {doc.document_reference_suffix ? `n° ••••${doc.document_reference_suffix} · ` : ""}{new Date(doc.uploaded_at).toLocaleDateString("fr-FR")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="vendor-setting-hint" style={{ marginTop: 14 }}>
        Les pièces sont conservées dans un stockage privé lorsqu'il est configuré. Kimoxa ne les affiche pas publiquement. La transmission sera bloquée si le stockage privé n'est pas opérationnel.
      </p>
    </section>
  );
}
