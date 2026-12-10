"use client";

import { MapPinIcon } from "@/app/components/Icons";
import { useState } from "react";
import SiteHeader from "@/app/components/SiteHeader";
import BottomNav from "@/app/components/BottomNav";

export default function AddressesClient({ initialUser, categories, initialAddresses }) {
  const [addresses, setAddresses] = useState(initialAddresses);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [libelle, setLibelle] = useState("");
  const [adresseTexte, setAdresseTexte] = useState("");
  const [phone, setPhone] = useState("");
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyActionId, setBusyActionId] = useState(null);

  async function load() {
    try {
      const res = await fetch("/api/addresses");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossible de charger vos adresses.");
      setAddresses(data.addresses || []);
      return true;
    } catch (err) {
      setError(err.message || "Impossible de charger vos adresses.");
      return false;
    }
  }

  function handleLocate() {
    setLocateError("");
    if (!navigator.geolocation) {
      setLocateError("La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        setCoords({ latitude, longitude });

        // Tentative de remplissage automatique du texte via Nominatim (OpenStreetMap, gratuit)
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`
          );
          const data = await res.json();
          if (data?.display_name) {
            setAdresseTexte(data.display_name);
          }
        } catch {
          // Si la recherche inversée échoue, on garde juste les coordonnées —
          // l'utilisateur peut compléter le texte manuellement.
        }

        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocateError(
          err.code === err.PERMISSION_DENIED
            ? "Autorisation refusée. Activez la localisation pour votre navigateur."
            : "Impossible de récupérer votre position."
        );
      }
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const res = await fetch("/api/addresses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          libelle,
          adresseTexte,
          phone,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur lors de l'enregistrement.");
      setSuccess("Adresse ajoutée.");
      setLibelle("");
      setAdresseTexte("");
      setPhone("");
      setCoords(null);
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err.message || "Impossible d'enregistrer cette adresse.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSetDefault(id) {
    if (busyActionId !== null) return;
    setError("");
    setSuccess("");
    setBusyActionId(id);
    try {
      const res = await fetch(`/api/addresses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parDefaut: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur lors de la mise à jour.");
      setSuccess("Adresse par défaut mise à jour.");
      await load();
    } catch (err) {
      setError(err.message || "Impossible de définir cette adresse par défaut.");
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleDelete(id) {
    if (busyActionId !== null) return;
    if (!window.confirm("Supprimer cette adresse ?")) return;
    setError("");
    setSuccess("");
    setBusyActionId(id);
    try {
      const res = await fetch(`/api/addresses/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur lors de la suppression.");
      setSuccess("Adresse supprimée.");
      await load();
    } catch (err) {
      setError(err.message || "Impossible de supprimer cette adresse.");
    } finally {
      setBusyActionId(null);
    }
  }

  return (
    <div className="shell">
      <SiteHeader initialUser={initialUser} categories={categories} />

      <div className="content">
        <div className="page-header">
          <h1>Mes adresses</h1>
          <p>Enregistrez vos adresses habituelles (domicile, travail...) pour les réutiliser à chaque commande.</p>
        </div>

        {error && <div className="error-box">{error}</div>}
        {success && <div className="success-box">{success}</div>}

        <div className="panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ marginBottom: 0 }}>Carnet d'adresses</h2>
            <button className="btn btn-primary" onClick={() => setShowForm((s) => !s)}>
              {showForm ? "Annuler" : "+ Ajouter une adresse"}
            </button>
          </div>

          {showForm && (
            <form onSubmit={handleSubmit} style={{ marginTop: 18 }}>
              <div className="form-row">
                <div>
                  <label htmlFor="a-libelle">Libellé</label>
                  <input
                    id="a-libelle"
                    required
                    value={libelle}
                    onChange={(e) => setLibelle(e.target.value)}
                    placeholder="Ex : Domicile, Travail"
                  />
                </div>
                <div>
                  <label htmlFor="a-phone">Téléphone (optionnel)</label>
                  <input
                    id="a-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ex : 70 00 00 00"
                  />
                </div>
              </div>

              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleLocate}
                disabled={locating}
                style={{ marginBottom: 10 }}
              >
                {locating ? "Localisation en cours..." : "Utiliser ma position actuelle"}
              </button>
              {locateError && <div className="error-box" style={{ marginBottom: 10 }}>{locateError}</div>}
              {coords && (
                <div className="success-box" style={{ marginBottom: 10, fontSize: "0.85rem" }}>
                  Position capturée ({coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)})
                </div>
              )}

              <div>
                <label htmlFor="a-texte">Adresse (quartier, repère...)</label>
                <textarea
                  id="a-texte"
                  required
                  rows={3}
                  value={adresseTexte}
                  onChange={(e) => setAdresseTexte(e.target.value)}
                  placeholder="Ex : Ouaga 2000, Cité Azimo, près de la pharmacie..."
                />
              </div>
              <button type="submit" className="btn btn-primary" style={{ marginTop: 10 }} disabled={saving}>
                Enregistrer l'adresse
              </button>
            </form>
          )}

          {addresses.length === 0 ? (
            <div className="empty-state">
              <div className="glyph"><MapPinIcon size={48} style={{ color: "var(--ink-300)" }} /></div>
              <p>Aucune adresse enregistrée pour l'instant.</p>
            </div>
          ) : (
            <div style={{ marginTop: 16 }}>
              {addresses.map((a) => (
                <div
                  key={a.id}
                  style={{
                    border: "1px solid var(--sand-200)",
                    borderRadius: 8,
                    padding: 14,
                    marginBottom: 10,
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 12,
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <strong>{a.libelle}</strong>
                      {a.par_defaut && <span className="badge badge-ok">Par défaut</span>}
                      {a.latitude && <span className="badge badge-ok" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><MapPinIcon size={12} /> Géolocalisée</span>}
                    </div>
                    <div style={{ fontSize: "0.9rem", color: "var(--ink-400)" }}>{a.adresse_texte}</div>
                    {a.phone && <div className="sku" style={{ marginTop: 4 }}>{a.phone}</div>}
                  </div>
                  <div className="stock-adjust" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {!a.par_defaut && (
                      <button className="btn btn-ghost" onClick={() => handleSetDefault(a.id)} disabled={busyActionId === a.id}>
                        {busyActionId === a.id ? "Mise à jour..." : "Définir par défaut"}
                      </button>
                    )}
                    <button className="btn btn-danger" onClick={() => handleDelete(a.id)} disabled={busyActionId === a.id}>
                      {busyActionId === a.id ? "Suppression..." : "Supprimer"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <BottomNav user={initialUser} />
    </div>
  );
}
