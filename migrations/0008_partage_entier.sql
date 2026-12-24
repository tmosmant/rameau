-- Un arbre est partagé en entier ou pas du tout : il n'y a plus de droit limité à une fiche.
-- Qui n'avait qu'un tel droit voyait déjà tout l'arbre : il continue, en lecture seule.
-- À appliquer après le déploiement : l'ancien Worker lit encore node_grants.
INSERT OR IGNORE INTO tree_shares (tree_id, email, created_at)
  SELECT tree_id, email, min(created_at) FROM node_grants GROUP BY tree_id, email;
DROP TABLE node_grants;
