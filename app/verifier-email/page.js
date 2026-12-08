import Link from "next/link";

export const metadata = { title: "Vérification de l'e-mail — Kimoxa", robots: { index: false } };

const MESSAGES = {
  ok: { titre: "Adresse e-mail confirmée ✅", texte: "Merci, votre compte est maintenant vérifié." },
  invalide: { titre: "Lien invalide ou expiré", texte: "Ce lien a déjà été utilisé ou a expiré. Connectez-vous : vous pourrez demander un nouveau lien depuis le bandeau en haut de page." },
  "trop-de-tentatives": { titre: "Trop de tentatives", texte: "Patientez un peu avant de réessayer." },
  erreur: { titre: "Une erreur est survenue", texte: "Réessayez dans quelques instants." },
};

export default async function VerifierEmailPage({ searchParams }) {
  const { statut } = await searchParams;
  const m = MESSAGES[statut] || MESSAGES.erreur;
  return (
    <main style={{ maxWidth: 480, margin: "64px auto", padding: "0 16px", textAlign: "center" }}>
      <h1 style={{ fontSize: "1.4rem", marginBottom: 12 }}>{m.titre}</h1>
      <p style={{ color: "#555", marginBottom: 24 }}>{m.texte}</p>
      <Link href="/" className="btn-primary">Retour à l'accueil</Link>
    </main>
  );
}
