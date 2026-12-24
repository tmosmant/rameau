-- Nombre de modifications par compte, par heure et par genre, pour le tableau de bord (worker/admin.js) :
-- l'historique d'un arbre s'arrête à 200 modifications et disparaît avec lui. Rien du contenu des arbres n'est gardé.
CREATE TABLE activity (
  hour INTEGER NOT NULL, -- heures écoulées depuis 1970 (UTC)
  author TEXT NOT NULL,
  action TEXT NOT NULL,
  changes INTEGER NOT NULL,
  PRIMARY KEY (hour, author, action)
) WITHOUT ROWID;
INSERT INTO activity (hour, author, action, changes)
  SELECT created_at / 3600000, author, action, count(*) FROM tree_changes GROUP BY 1, 2, 3;
-- Le compte se fait dans la base : l'enregistrement d'un arbre n'a pas à s'en occuper.
CREATE TRIGGER count_activity AFTER INSERT ON tree_changes BEGIN
  INSERT INTO activity (hour, author, action, changes) VALUES (NEW.created_at / 3600000, NEW.author, NEW.action, 1)
    ON CONFLICT (hour, author, action) DO UPDATE SET changes = changes + 1;
END;
