-- Comptes (connexion par code envoyé par email), arbres en ligne et partages.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- Un seul code valide par adresse. sends/window_start limitent les envois par heure.
CREATE TABLE login_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL,
  window_start INTEGER NOT NULL,
  sends INTEGER NOT NULL DEFAULT 1
);

-- Seule l'empreinte SHA-256 du jeton de session est stockée.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Le GEDCOM est stocké compressé (gzip), tel que le navigateur l'envoie.
CREATE TABLE trees (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  people INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  gedcom BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX trees_owner ON trees(owner_id, updated_at);

-- Partage en lecture seule, par adresse email (le compte peut ne pas encore exister).
CREATE TABLE tree_shares (
  tree_id TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tree_id, email)
);
CREATE INDEX tree_shares_email ON tree_shares(email);

-- Écriture sur une fiche : la personne peut ajouter des parents et des enfants à cette fiche.
CREATE TABLE node_grants (
  tree_id TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  person_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tree_id, email, person_id)
);
CREATE INDEX node_grants_email ON node_grants(email);
