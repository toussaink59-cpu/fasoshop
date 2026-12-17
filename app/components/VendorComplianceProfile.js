"use client";

import { useEffect, useRef, useState } from "react";

const DOCUMENT_LABELS = {
  identity: "Pièce d'identité",
  business_registration: "Immatriculation / RCCM",
  tax_registration: "Identification fiscale / IFU",
  activity_authorization: "Autorisation professionnelle",
  other: "Autre justificatif",
};

const DOCUMENT_STATUS = {
  pending: "En cours de vérification",
  approved: "Validé",
  rejected: "À remplacer",
  superseded: "Remplacé",
  legacy: "Dossier précédent",
};

const IDENTITY_STATUS = {
  not_started: "Informations à compléter",
  pending: "En cours de vérification",
  needs_information: "Complément demandé",
  verified: "Profil vérifié",
  restricted: "Vérification complémentaire",
  rejected: "Correction demandée",
  legacy_review: "Dossier à examiner",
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
  const identityStatusLabel = IDENTITY_STATUS[identityStatus] || "Statut à vérifier";
  const statusTone = identityStatus === "verified"
    ? "is-success"
    : ["rejected", "restricted", "needs_information"].includes(identityStatus)
      ? "is-attention"
      : "is-pending";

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

  async function refreshShop() {
    const response = await fetch("/api/vendor/shop", { cache: "no-store" });
    const data = await response.json();
    if (response.ok && data.shop && onShopUpdated) onShopUpdated(data.shop);
  }

  async function refreshDocuments() {
    const response = await fetch("/api/vendor/shop/documents", { cache: "no-store" });
    const data = await response.json();
    if (response.ok) setDocuments(data.documents || []);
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
      await refreshShop();
      setSuccess("Vos informations ont bien été enregistrées.");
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
      setError("Veuillez sélectionner un fichier.");
      return;
    }
    if (documentType === "identity" && !documentNumber.trim()) {
      setError("Veuillez renseigner le numéro de votre pièce.");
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

      const response = await fetch("/api/vendor/shop/documents", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible d'envoyer le justificatif.");

      setFile(null);
      setDocumentNumber("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      await Promise.all([refreshDocuments(), refreshShop()]);
      setSuccess("Document envoyé. Il sera examiné par notre équipe.");
    } catch (err) {
      setError(err.message || "Une erreur est survenue.");
    } finally {
      setUploading(false);
    }
  }

  const acceptedFormats = documentType === "identity"
    ? "Formats acceptés : JPG, PNG ou WEBP. 5 Mo maximum."
    : "Formats acceptés : JPG, PNG, WEBP ou PDF. 5 Mo maximum.";

  return (
    <section className="vendor-setting-card vendor-profile" aria-labelledby="vendor-profile-title">
      <header className="vendor-profile__header">
        <div>
          <p className="vendor-profile__eyebrow">Espace vendeur</p>
          <h3 id="vendor-profile-title">Profil professionnel</h3>
          <p className="vendor-profile__intro">
            Gérez les informations de votre activité et vos documents de vérification.
          </p>
        </div>
        <span className={`vendor-profile__status ${statusTone}`} role="status">
          {identityStatusLabel}
        </span>
      </header>

      {error && <div className="error-box" role="alert">{error}</div>}
      {success && <div className="success-box" role="status">{success}</div>}

      <form onSubmit={saveProfile} className="vendor-profile__form">
        <section className="vendor-profile__section" aria-labelledby="vendor-profile-business-title">
          <div className="vendor-profile__section-heading">
            <h4 id="vendor-profile-business-title">Informations sur votre activité</h4>
            <p>Les informations marquées d’un astérisque sont obligatoires.</p>
          </div>

          <div className="vendor-profile__fields">
            <div className="vendor-profile__field">
              <label htmlFor="vendor-legal-entity">Titulaire de la boutique *</label>
              <select
                id="vendor-legal-entity"
                required
                value={form.legalEntityType}
                onChange={(event) => update("legalEntityType", event.target.value)}
              >
                <option value="individual">Personne physique</option>
                <option value="company">Entreprise / personne morale</option>
              </select>
            </div>

            <div className="vendor-profile__field">
              <label htmlFor="vendor-activity-nature">Nature de l’activité *</label>
              <select
                id="vendor-activity-nature"
                required
                value={form.activityNature}
                onChange={(event) => update("activityNature", event.target.value)}
              >
                <option value="to_review">À préciser</option>
                <option value="non_professional">Vente non professionnelle</option>
                <option value="professional">Activité professionnelle</option>
              </select>
            </div>

            <div className="vendor-profile__field vendor-profile__field--full">
              <label htmlFor="vendor-activity-description">Description de l’activité *</label>
              <textarea
                id="vendor-activity-description"
                required
                minLength={10}
                maxLength={1500}
                rows={3}
                value={form.activityDescription}
                onChange={(event) => update("activityDescription", event.target.value)}
                placeholder="Décrivez simplement les produits ou services proposés."
              />
            </div>

            <div className="vendor-profile__field">
              <label htmlFor="vendor-business-name">Nom commercial ou raison sociale</label>
              <input
                id="vendor-business-name"
                maxLength={200}
                value={form.businessName}
                onChange={(event) => update("businessName", event.target.value)}
                placeholder="Nom de votre activité"
              />
            </div>

            <div className="vendor-profile__field">
              <label htmlFor="vendor-business-address">Adresse ou localisation *</label>
              <input
                id="vendor-business-address"
                required
                minLength={5}
                maxLength={500}
                value={form.businessAddress}
                onChange={(event) => update("businessAddress", event.target.value)}
                placeholder="Quartier, ville"
              />
            </div>

            <div className="vendor-profile__field">
              <label htmlFor="vendor-rccm">RCCM / immatriculation</label>
              <input
                id="vendor-rccm"
                maxLength={100}
                value={form.rccmNumber}
                onChange={(event) => update("rccmNumber", event.target.value)}
                placeholder="Numéro, si applicable"
              />
            </div>

            <div className="vendor-profile__field">
              <label htmlFor="vendor-ifu">IFU</label>
              <input
                id="vendor-ifu"
                maxLength={100}
                value={form.ifuNumber}
                onChange={(event) => update("ifuNumber", event.target.value)}
                placeholder="Numéro, si applicable"
              />
            </div>
          </div>

          <div className="vendor-profile__regulated">
            <label className="vendor-profile__toggle" htmlFor="vendor-regulated-activity">
              <input
                id="vendor-regulated-activity"
                type="checkbox"
                checked={form.isRegulatedActivity}
                onChange={(event) => update("isRegulatedActivity", event.target.checked)}
              />
              <span>
                <strong>Mon activité nécessite une autorisation</strong>
                <small>À cocher si votre activité ou certains produits sont réglementés.</small>
              </span>
            </label>
          </div>

          {form.isRegulatedActivity && (
            <div className="vendor-profile__fields vendor-profile__regulated-fields">
              <div className="vendor-profile__field vendor-profile__field--full">
                <label htmlFor="vendor-regulated-details">Activité ou produits concernés *</label>
                <textarea
                  id="vendor-regulated-details"
                  required
                  minLength={5}
                  rows={2}
                  maxLength={800}
                  value={form.regulatedActivityDetails}
                  onChange={(event) => update("regulatedActivityDetails", event.target.value)}
                />
              </div>
              <div className="vendor-profile__field">
                <label htmlFor="vendor-auth-type">Type d’autorisation</label>
                <input
                  id="vendor-auth-type"
                  maxLength={120}
                  value={form.professionalAuthorizationType}
                  onChange={(event) => update("professionalAuthorizationType", event.target.value)}
                />
              </div>
              <div className="vendor-profile__field">
                <label htmlFor="vendor-auth-number">Numéro d’autorisation</label>
                <input
                  id="vendor-auth-number"
                  maxLength={120}
                  value={form.professionalAuthorizationNumber}
                  onChange={(event) => update("professionalAuthorizationNumber", event.target.value)}
                />
              </div>
              <div className="vendor-profile__field">
                <label htmlFor="vendor-auth-expiry">Date d’expiration</label>
                <input
                  id="vendor-auth-expiry"
                  type="date"
                  value={form.professionalAuthorizationExpiresAt}
                  onChange={(event) => update("professionalAuthorizationExpiresAt", event.target.value)}
                />
              </div>
            </div>
          )}

          <div className="vendor-profile__consent">
            <input
              id="vendor-public-information-ack"
              type="checkbox"
              required
              checked={form.publicSellerInformationAcknowledged}
              onChange={(event) => update("publicSellerInformationAcknowledged", event.target.checked)}
            />
            <label htmlFor="vendor-public-information-ack">
              Je reconnais que mon nom de vendeur, le nom commercial, l’activité, la localisation et les identifiants professionnels applicables de ma boutique pourront être visibles par les acheteurs. Mes justificatifs ne sont pas publiés.
            </label>
          </div>

          <div className="vendor-profile__actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Enregistrement…" : "Enregistrer les informations"}
            </button>
          </div>
        </section>
      </form>

      <section className="vendor-profile__section vendor-profile__documents" aria-labelledby="vendor-profile-documents-title">
        <div className="vendor-profile__section-heading">
          <h4 id="vendor-profile-documents-title">Documents de vérification</h4>
          <p>Ajoutez les documents nécessaires à la vérification de votre boutique.</p>
        </div>

        <form onSubmit={uploadDocument} className="vendor-profile__form">
          <div className="vendor-profile__fields">
            <div className="vendor-profile__field">
              <label htmlFor="vendor-document-type">Type de document *</label>
              <select
                id="vendor-document-type"
                value={documentType}
                onChange={(event) => {
                  setDocumentType(event.target.value);
                  setFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
              >
                <option value="identity">Pièce d’identité</option>
                <option value="business_registration">Immatriculation / RCCM</option>
                <option value="tax_registration">Identification fiscale / IFU</option>
                <option value="activity_authorization">Autorisation professionnelle</option>
                <option value="other">Autre justificatif</option>
              </select>
            </div>

            {documentType === "identity" && (
              <div className="vendor-profile__field">
                <label htmlFor="vendor-identity-type">Type de pièce *</label>
                <select
                  id="vendor-identity-type"
                  value={identityType}
                  onChange={(event) => setIdentityType(event.target.value)}
                >
                  <option value="cni">Carte nationale d’identité</option>
                  <option value="passeport">Passeport</option>
                  <option value="permis">Permis de conduire</option>
                </select>
              </div>
            )}

            {documentType === "identity" && (
              <div className="vendor-profile__field vendor-profile__field--full">
                <label htmlFor="vendor-identity-number">Numéro de la pièce *</label>
                <input
                  id="vendor-identity-number"
                  required
                  maxLength={100}
                  value={documentNumber}
                  onChange={(event) => setDocumentNumber(event.target.value)}
                  autoComplete="off"
                />
              </div>
            )}

            <div className="vendor-profile__field vendor-profile__field--full">
              <label htmlFor="vendor-verification-file">Fichier justificatif *</label>
              <input
                ref={fileInputRef}
                id="vendor-verification-file"
                type="file"
                accept={documentType === "identity"
                  ? "image/jpeg,image/png,image/webp"
                  : "image/jpeg,image/png,image/webp,application/pdf"}
                required
                onChange={(event) => setFile(event.target.files?.[0] || null)}
              />
              <p className="vendor-profile__field-note">{acceptedFormats}</p>
              {file && (
                <p className="vendor-profile__selected-file">
                  {file.name} · {(file.size / 1024 / 1024).toFixed(2)} Mo
                </p>
              )}
            </div>
          </div>

          <div className="vendor-profile__actions">
            <button type="submit" className="btn btn-primary" disabled={uploading || loading}>
              {uploading ? "Envoi en cours…" : "Envoyer le document"}
            </button>
          </div>
        </form>

        <div className="vendor-profile__history">
          <div className="vendor-profile__history-heading">
            <h5>Documents transmis</h5>
            {!loading && <span>{documents.length}</span>}
          </div>
          {loading ? (
            <p className="vendor-profile__empty">Chargement des documents…</p>
          ) : documents.length === 0 ? (
            <p className="vendor-profile__empty">Aucun document transmis pour le moment.</p>
          ) : (
            <ul className="vendor-profile__document-list">
              {documents.map((doc) => (
                <li key={doc.id} className="vendor-profile__document-item">
                  <div>
                    <strong>
                      {doc.document_type === "identity"
                        ? (doc.document_subtype === "passeport"
                          ? "Passeport"
                          : doc.document_subtype === "permis"
                            ? "Permis de conduire"
                            : "Carte nationale d’identité")
                        : DOCUMENT_LABELS[doc.document_type] || doc.document_type}
                    </strong>
                    <small>
                      {new Date(doc.uploaded_at).toLocaleDateString("fr-FR")}
                      {doc.document_reference_suffix ? ` · ••••${doc.document_reference_suffix}` : ""}
                    </small>
                  </div>
                  <span className={`vendor-profile__document-status status-${doc.status}`}>
                    {DOCUMENT_STATUS[doc.status] || "Reçu"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </section>
  );
}
