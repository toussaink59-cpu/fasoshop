-- =====================================================
-- Migration 041 — vérification d'adresse e-mail
-- Idempotente. Ajoute la date de vérification sur users et la table
-- des jetons (stockés hachés, usage unique, expiration 24 h).
-- Les comptes existants restent NON vérifiés (aucune fausse
-- vérification n'est inventée) : ils verront un bandeau et pourront
-- se faire renvoyer le lien.
-- =====================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user
  ON email_verification_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_hash
  ON email_verification_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_expires
  ON email_verification_tokens(expires_at);
