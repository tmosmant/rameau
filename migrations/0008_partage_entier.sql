-- Un arbre est partagé en entier, en lecture seule ('reader') ou en partage total ('editor').
-- À appliquer avant le déploiement : le nouveau Worker lit « role », l'ancien l'ignore.
ALTER TABLE tree_shares ADD COLUMN role TEXT NOT NULL DEFAULT 'reader';
-- Qui n'avait qu'un droit limité à une fiche voyait déjà tout l'arbre : il continue, en lecture seule.
INSERT OR IGNORE INTO tree_shares (tree_id, email, created_at)
  SELECT tree_id, email, min(created_at) FROM node_grants GROUP BY tree_id, email;
