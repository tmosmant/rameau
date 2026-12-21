# Rameau

Rameau est une application web de généalogie qui permet d’explorer et de modifier un arbre à partir d’un fichier GEDCOM.

[Ouvrir Rameau](https://rameau.mosmant.fr/)

## Utiliser Rameau

1. Clique sur **Importer un fichier** et sélectionne ton fichier `.ged`. Un arbre de démonstration est disponible au démarrage.
2. Recherche une personne par prénom ou par nom, puis ouvre sa fiche pour consulter ses événements et ses liens familiaux.
3. Choisis **Vue centrée** pour explorer les proches d’une personne, ou **Arbre complet** pour voir l’ensemble. Le plein écran conserve la recherche et les commandes de navigation.
4. Ajoute une personne ou modifie les informations d’une personne existante. Le formulaire propose des valeurs issues de l’arbre pour les noms, lieux, dates et professions.
5. Dans la section **Famille** d’une fiche, chaque emplacement (parent, frère ou sœur, partenaire, enfant d’une union) a un bouton **+**. Il permet de relier une personne déjà présente dans l’arbre ou d’en créer une nouvelle ; la famille GEDCOM concernée est déduite de l’emplacement. Le bouton de détachement retire un lien après confirmation. Les liens impossibles (boucle, troisième parent…) sont refusés et les écarts d’âge improbables signalés.
6. Clique sur **Exporter** dans la barre du haut pour télécharger le GED mis à jour.

Dans **Réglages**, tu peux choisir les champs visibles sur les fiches repliées et restaurer les préférences par défaut.

## Données

Le navigateur lit le GED localement. Les arbres modifiés sont enregistrés dans IndexedDB sur l’appareil, et les préférences dans le stockage local du navigateur. Les arbres enregistrés sont accessibles depuis le sélecteur au-dessus de l’arbre. Pour transférer l’arbre vers un autre appareil, exporte le GED puis importe-le sur cet appareil.

Un export GEDCOM en UTF-8 est recommandé. Si ton fichier utilise ANSEL, réexporte-le en UTF-8 depuis ton logiciel de généalogie.

## Développement

Le projet utilise JavaScript, Vite et Canvas. La CI utilise Node.js 24.

```sh
npm ci
npm run dev
```

L’adresse du serveur local est affichée par Vite, généralement [http://localhost:5173](http://localhost:5173/).

```sh
npm test
npm run build
npm run preview
```

## Déploiement

Rameau est hébergé sur Cloudflare Workers, à l’adresse [rameau.mosmant.fr](https://rameau.mosmant.fr/). Après chaque push sur `main`, Cloudflare Workers Builds lance `npm test && npm run build` puis `npx wrangler deploy`, qui publie le dossier `dist` en ressources statiques (voir [`wrangler.jsonc`](wrangler.jsonc)). Si un test échoue, rien n’est déployé.
