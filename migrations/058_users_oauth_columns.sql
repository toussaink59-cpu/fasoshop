-- Colonnes utilisées par la connexion Google et le changement de mot de passe,
-- absentes des migrations précédentes. Additive et rejouable.
ALTER TABLE users ADD COLUMN IF NOT EXISTS provider TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_picture TEXT;
