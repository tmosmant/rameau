-- Sauvegardes hebdomadaires des arbres en ligne. Les fichiers sont dans R2 (clé « sauvegardes/<arbre>/… ») ;
-- cette table sert à savoir quoi sauvegarder, quoi effacer et combien de place est prise.
-- Pas de clé étrangère vers trees : la sauvegarde d'un arbre supprimé reste un mois.
CREATE TABLE tree_backups (
  key TEXT PRIMARY KEY,
  tree_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX tree_backups_tree ON tree_backups(tree_id, created_at);
