-- Historique des modifications d'un arbre en ligne : qui, quand, quoi, et de quoi l'annuler.
-- change contient les fiches touchées, avant et après (JSON compressé en gzip, voir src/history.js).
CREATE TABLE tree_changes (
  tree_id TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  author TEXT NOT NULL,
  action TEXT NOT NULL,
  subject TEXT NOT NULL,
  undoes INTEGER,
  change BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tree_id, revision)
);
