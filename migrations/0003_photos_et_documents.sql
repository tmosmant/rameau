-- Photos et documents des arbres en ligne. Les fichiers sont dans R2 (clé « <arbre>/<nom> ») ;
-- cette table sert aux droits, au type servi et aux quotas.
CREATE TABLE tree_files (
  tree_id TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tree_id, name)
);
