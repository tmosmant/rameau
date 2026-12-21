-- Comptes avec email et mot de passe, gérés par Rameau (à la place de Cloudflare Access).
-- Les comptes déjà créés par Access ont une adresse vérifiée et pas encore de mot de passe :
-- leur propriétaire en choisit un après un dernier code reçu par email.
ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN email_verified_at INTEGER;
-- Double authentification par application (Ente Auth, Google Authenticator…), activée quand totp_enabled_at est rempli.
ALTER TABLE users ADD COLUMN totp_secret TEXT;
ALTER TABLE users ADD COLUMN totp_enabled_at INTEGER;
-- Dernier pas de 30 s accepté : un même code ne sert qu'une fois.
ALTER TABLE users ADD COLUMN totp_last_step INTEGER;
UPDATE users SET email_verified_at = created_at;

-- Seule l'empreinte SHA-256 du jeton de session est stockée. Une session dure un mois et se prolonge à l'usage.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  -- password, passkey ou email : une session ouverte par code email peut choisir un nouveau mot de passe sans l'ancien.
  method TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Codes de secours de la double authentification : chacun sert une fois.
CREATE TABLE recovery_codes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  PRIMARY KEY (user_id, code_hash)
);

-- Passkeys (Touch ID, Face ID, Windows Hello, clé de sécurité…).
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT NOT NULL DEFAULT '[]',
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX passkeys_user ON passkeys(user_id);

-- Étapes de connexion en attente : défi d'une passkey, ou code de double authentification après le mot de passe.
CREATE TABLE auth_challenges (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

-- Essais de connexion récents, par adresse et par réseau, pour freiner les essais de mots de passe.
CREATE TABLE auth_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
