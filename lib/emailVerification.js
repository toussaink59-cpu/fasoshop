// lib/emailVerification.js
// Vérification d'adresse e-mail : jeton aléatoire (32 octets), stocké haché
// (SHA-256), usage unique, expiration 24 h. Même schéma que la
// réinitialisation de mot de passe.
import crypto from "crypto";
import sql from "@/lib/db";
import { sendMail } from "@/lib/email";
import { getSiteUrl } from "@/lib/siteUrl";

const TTL_HOURS = 24;

const hashToken = (raw) =>
  crypto.createHash("sha256").update(raw).digest("hex");

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return entities[char];
});

/**
 * Crée un jeton (les anciens non utilisés sont invalidés) et envoie le
 * lien par e-mail. Ne lève jamais : l'inscription ne doit pas échouer
 * parce que l'envoi d'un e-mail a échoué (le bandeau permet de renvoyer).
 * @returns {Promise<{sent:boolean, url?:string}>} url seulement en E2E.
 */
export async function sendVerificationEmail({ id, email, full_name }) {
  try {
    const raw = crypto.randomBytes(32).toString("hex");

    await sql`
      UPDATE email_verification_tokens
      SET expires_at = now()
      WHERE user_id = ${id} AND used_at IS NULL AND expires_at > now()
    `;
    await sql`
      INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
      VALUES (${id}, ${hashToken(raw)}, now() + ${TTL_HOURS + " hours"}::interval)
    `;

    const url = `${getSiteUrl()}/api/auth/verify-email?token=${raw}`;

    if (process.env.E2E_TEST_MODE === "1") {
      return { sent: false, url };
    }

    const firstName = (full_name || "").split(" ")[0] || "Bonjour";
    const firstNameHtml = escapeHtml(firstName);
    const result = await sendMail({
      to: email,
      subject: "Confirmez votre adresse e-mail — Kimoxa",
      text:
        `${firstName},\n\nConfirmez votre adresse e-mail pour sécuriser votre compte Kimoxa :\n${url}\n\n` +
        `Ce lien est valable ${TTL_HOURS} heures. Si vous n'êtes pas à l'origine de cette inscription, ignorez ce message.`,
      html:
        `<p>${firstNameHtml},</p>` +
        `<p>Confirmez votre adresse e-mail pour sécuriser votre compte Kimoxa :</p>` +
        `<p><a href="${url}" style="display:inline-block;padding:12px 20px;background:#0d1220;color:#fff;border-radius:8px;text-decoration:none">Confirmer mon e-mail</a></p>` +
        `<p style="color:#666;font-size:13px">Ce lien est valable ${TTL_HOURS} heures. Si vous n'êtes pas à l'origine de cette inscription, ignorez ce message.</p>`,
    });
    return { sent: !!result?.sent };
  } catch (err) {
    console.error("[email-verification] envoi impossible:", err?.message);
    return { sent: false };
  }
}

/**
 * Consomme un jeton. Marque l'e-mail comme vérifié si le jeton est valide.
 * @returns {Promise<boolean>}
 */
export async function consumeVerificationToken(rawToken) {
  if (typeof rawToken !== "string" || !/^[a-f0-9]{64}$/.test(rawToken)) return false;

  return sql.begin(async (tx) => {
    const rows = await tx`
      UPDATE email_verification_tokens
      SET used_at = now()
      WHERE token_hash = ${hashToken(rawToken)}
        AND used_at IS NULL
        AND expires_at > now()
      RETURNING user_id
    `;
    if (rows.length === 0) return false;

    await tx`
      UPDATE users SET email_verified_at = COALESCE(email_verified_at, now())
      WHERE id = ${rows[0].user_id}
    `;
    return true;
  });
}

/** Vrai si l'adresse e-mail de l'utilisateur est vérifiée. */
export async function isEmailVerified(userId) {
  const [u] = await sql`SELECT email_verified_at FROM users WHERE id = ${userId}`;
  return !!u?.email_verified_at;
}
