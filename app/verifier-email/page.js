import Link from "next/link";

export const metadata = {
  title: "Vérification de l'e-mail — Kimoxa",
  robots: { index: false },
  referrer: "no-referrer",
};

const MESSAGES = {
  ok: { titre: "Adresse e-mail confirmée", texte: "Merci, votre compte est maintenant vérifié. Vous pouvez continuer." },
  attente: { titre: "Vérifiez votre boîte e-mail", texte: "Votre compte reste limité jusqu'à la confirmation de votre adresse. Ouvrez le lien reçu par e-mail, puis confirmez l'action sur cette page." },
  invalide: { titre: "Lien invalide ou expiré", texte: "Ce lien a déjà été utilisé ou a expiré. Connectez-vous pour demander un nouveau lien." },
  "trop-de-tentatives": { titre: "Trop de tentatives", texte: "Patientez un peu avant de réessayer." },
  erreur: { titre: "Une erreur est survenue", texte: "Réessayez dans quelques instants." },
};

export default async function VerifierEmailPage({ searchParams }) {
  const { statut, token } = await searchParams;
  const validToken = typeof token === "string" && /^[a-f0-9]{64}$/.test(token);
  const message = MESSAGES[statut] || MESSAGES.attente;

  return (
    <main style={{ maxWidth: 480, margin: "64px auto", padding: "0 16px", textAlign: "center" }}>
      {validToken ? (
        <>
          <h1 style={{ fontSize: "1.4rem", marginBottom: 12 }}>Confirmer votre adresse e-mail</h1>
          <p style={{ color: "#555", marginBottom: 24 }}>Cliquez sur le bouton pour terminer la vérification. Cette étape évite qu'un scanner automatique d'e-mails valide le lien à votre place.</p>
          <form action="/api/auth/verify-email" method="POST">
            <input type="hidden" name="token" value={token} />
            <button type="submit" className="btn-primary">Confirmer mon adresse e-mail</button>
          </form>
        </>
      ) : (
        <>
          <h1 style={{ fontSize: "1.4rem", marginBottom: 12 }}>{message.titre}</h1>
          <p style={{ color: "#555", marginBottom: 24 }}>{message.texte}</p>
          {statut === "ok" ? (
            <Link href="/" className="btn-primary">Continuer</Link>
          ) : (
            <Link href="/login" className="btn-primary">Se connecter</Link>
          )}
        </>
      )}
    </main>
  );
}
