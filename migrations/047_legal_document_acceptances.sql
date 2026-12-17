-- Preuve versionnée de l'acceptation des documents légaux à l'inscription.
-- Migration additive : aucune donnée ni table existante n'est modifiée ou supprimée.
CREATE TABLE IF NOT EXISTS legal_document_acceptances (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_key VARCHAR(40) NOT NULL
    CHECK (document_key IN ('cgu', 'cgv', 'privacy_policy', 'seller_financial_terms')),
  document_version VARCHAR(20) NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acceptance_method VARCHAR(40) NOT NULL DEFAULT 'signup_checkbox',
  UNIQUE (user_id, document_key, document_version)
);

CREATE INDEX IF NOT EXISTS idx_legal_acceptances_user_time
  ON legal_document_acceptances(user_id, accepted_at DESC);
