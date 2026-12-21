-- Nombre de lectures d'actes par compte et par jour (UTC), pour qu'un seul compte n'épuise pas le quota gratuit de l'IA.
CREATE TABLE act_reads (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
