"use client";
import { useEffect, useState } from "react";

// Bandeau affiché uniquement lorsque la confirmation reste nécessaire pour accéder au compte.
export default function EmailVerifyBanner() {
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d?.user) return;
        const verificationSatisfied =
          typeof d.user.email_verification_satisfied === "boolean"
            ? d.user.email_verification_satisfied
            : Boolean(d.user.email_verified_at);
        if (!verificationSatisfied) setShow(true);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!show) return null;

  async function resend() {
    setBusy(true);
    try {
      const r = await fetch("/api/auth/resend-verification", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setMsg(d.alreadyVerified ? "Déjà confirmée." : "Lien envoyé : vérifiez votre boîte mail (et les spams).");
      else setMsg(d.error || "Envoi impossible pour le moment.");
    } catch {
      setMsg("Envoi impossible pour le moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="status" style={{ background: "#fff7e0", color: "#5c4400", borderBottom: "1px solid #f0d98a", padding: "8px 16px", fontSize: 14, textAlign: "center" }}>
      {msg || "Confirmez votre adresse e-mail pour sécuriser votre compte."}{" "}
      {!msg.startsWith("Lien envoyé") && (
        <button type="button" onClick={resend} disabled={busy} style={{ background: "none", border: 0, color: "inherit", textDecoration: "underline", cursor: "pointer", fontSize: "inherit" }}>
          {busy ? "Envoi…" : "Renvoyer le lien"}
        </button>
      )}
    </div>
  );
}
