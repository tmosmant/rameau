# Rameau

[![Site en ligne](https://img.shields.io/website?url=https%3A%2F%2Frameau.org&label=rameau.org&up_message=en%20ligne&down_message=hors%20ligne&logo=cloudflare&logoColor=white)](https://rameau.org/)
[![Hébergé sur Cloudflare Workers](https://img.shields.io/badge/h%C3%A9berg%C3%A9%20sur-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/static-assets/)
[![Déployé par Workers Builds](https://img.shields.io/badge/d%C3%A9ploy%C3%A9%20par-Workers%20Builds-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/ci-cd/builds/)
[![Aperçus de PR](https://img.shields.io/badge/aper%C3%A7us%20de%20PR-activ%C3%A9s-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/configuration/previews/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-24-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)

Rameau est une application web de généalogie qui permet d’explorer et de modifier un arbre à partir d’un fichier GEDCOM, directement dans le navigateur.

**[Ouvrir Rameau → rameau.org](https://rameau.org/)**

## Fonctionnalités

- **Import et export GEDCOM** : le fichier `.ged` est lu localement, modifié dans l’appli, puis réexporté. Un arbre importé sans compte s’enregistre sur l’appareil en un clic. Les lignes illisibles et les liens sans destination sont signalés à l’import. GEDCOM 5.5.1 et 7 sont lus, ainsi que les archives GEDZIP (`.gdz`) avec leurs photos.
- **Ajouter un fichier à l’arbre ouvert** : à l’import, le fichier complète l’arbre ouvert ou s’ouvre comme un autre arbre. Les personnes présentes des deux côtés sont reconnues (nom, dates, lieux, proches) et leurs unions réunies ; les cas douteux sont demandés, et on choisit quelle version garder quand les deux se contredisent. L’ajout s’annule en une fois, depuis le message ou l’historique ([`src/tree-import.js`](src/tree-import.js)).
- **Fichier remis au propre** : à l’import, les dates écrites en toutes lettres ou en chiffres (« 17 Juillet 1891 », « November 9, 1807 », « 10/14/1911 ») prennent la forme standard ([`src/standard-date.js`](src/standard-date.js)), les naissances et décès répétés pour chaque source n’en font plus qu’un, et les personnes que le fichier contient en double peuvent être réunies avec leurs unions. Dans un arbre importé auparavant, ces dates sont comprises sans être réécrites.
- **Fiche confidentielle** : une case dans « Modifier » cache une personne aux invités en lecture seule et à l’export pour partager. La marque est écrite dans le GEDCOM (`RESN`).
- **Fiche confirmée** : une case dans « Modifier », mise et retirée à la main, affiche une coche sur la personne dans l’arbre. La marque est écrite dans le GEDCOM (`_CONFIRMED Y`) et relue à l’import.
- **Export pour partager** : quand le fichier contient des données marquées confidentielles (`RESN`), un second export les laisse de côté, avec les liens, notes, sources et événements de couple qui ne concernaient qu’elles. Les textes libres ne sont pas relus.
- **Export CSV** : la liste des personnes (prénoms, nom, année et lieu de naissance) pour un tableur, données confidentielles comprises.
- **Arbre interactif** sur Canvas, en **vue centrée** sur une personne ou en **arbre complet**, avec zoom, recentrage, plein écran et navigation au pavé tactile ou au doigt.
- **Interface compacte** : une barre (arbre ouvert, recherche, outils, ajout, compte) et une ligne pour la personne active et le choix de la vue, pour laisser la place à l’arbre sur les petits écrans.
- **Menu des arbres** : un clic sur le nom de l’arbre ouvre un menu en deux parties : la liste des arbres (avec l’exemple et l’import d’un fichier), puis les actions sur l’arbre ouvert (lire un acte, partager, exporter). Le crayon à côté d’un arbre permet de le renommer ou de le supprimer.
- **Recherche** par nom ou prénom avec suggestions, accessible avec la touche `/`, y compris en plein écran.
- **Fiches détaillées** : consultation et modification dans la même fenêtre, section par section ; événements, lieux, professions, parrains et marraines, témoins, heure, poids et taille, circonstances du décès, mariages civil et religieux (champs des exports Cent Familles compris).
- **Section Famille** : « Consulter » montre les proches sans rien changer ; tout se modifie dans « Modifier », sections Parents et Unions. On y ajoute parents, frères et sœurs, unions et enfants, en reliant une personne existante ou en la créant sur place, et on y remplit les mariages. Chaque union montre d’emblée la date, le lieu et les témoins de son mariage, civil ou religieux ; laissés vides, ils n’écrivent rien. Rien n’est écrit avant « Enregistrer ». Les liens impossibles sont refusés et les écarts d’âge improbables signalés. Un enfant ajouté à un couple connu rejoint ce couple au lieu d’en créer un second. Une filiation réfutée dans le fichier (`STAT DISPROVEN`) est mentionnée sur la fiche, sans compter dans l’arbre.
- **Outils** (dans la barre du haut) :
  - **Dates à fêter** : anniversaires, anniversaires de mariage et dates de mémoire de l’année à venir, à partir des dates complètes de l’arbre.
  - **Lien de parenté** : « Qui est… pour… ? », avec les ancêtres communs ou les mariages qui relient deux personnes, et le chemin affiché dans l’arbre.
  - **Vérification** : doublons possibles et incohérences (décès avant la naissance, parent trop jeune, boucle…). Les dates approximatives sont prises avec leur marge, et chaque signalement peut être ignoré. Deux fiches en doublon se **fusionnent** : elles sont comparées côte à côte, on ne choisit que là où elles se contredisent, et les unions communes sont réunies.
  - **Historique** : les 200 dernières modifications de l’arbre, avec leur détail (avant / après) et leur auteur pour un arbre en ligne. Chacune peut être annulée, puis rétablie, tant que la même information n’a pas changé depuis. Sur un arbre partagé, seul le propriétaire voit l’historique. Il n’est pas dans l’export GEDCOM.
  - **Listes** : toutes les personnes par nom, lieu ou métier, avec filtre, et impression par `Ctrl+P`. Les orthographes proches d’un lieu (accents, tirets) sont réunies.
  - **À chercher** : les hommes de l’arbre qui ressemblent à un Mort pour la France de 14-18, puis ce qui manque aux ancêtres (ceux du numéro 1 de la numérotation Sosa, sinon de la personne ouverte), avec le site où le trouver ([`src/leads.js`](src/leads.js)). La liste des soldats vient de [Mémoire des hommes](https://www.memoiredeshommes.defense.gouv.fr/) (ministère des Armées, décembre 2022, licence ouverte Etalab). Elle est rangée par nom de famille dans `public/soldats/`, 45 Mo préparés par [`scripts/build-soldiers.js`](scripts/build-soldiers.js) : le navigateur ne lit que les fichiers utiles et compare lui-même, aucun nom n’est envoyé. Les sites des archives départementales viennent de [data.gouv.fr](https://www.data.gouv.fr/datasets/principaux-corpus-darchives-numerises-et-mis-en-ligne-par-les-archives-departementales) (licence ouverte 2.0).
  - **Statistiques** : naissances par période, âge au mariage et au décès, ancêtres trouvés par génération, fiches à compléter.
- **Vue des ancêtres** : en arbre, en éventail ou en frise (une ligne par vie, au fil des années), avec les numéros **Sosa**. La personne choisie comme nº 1 numérote tout l’arbre (le choix est retenu sur l’appareil).
- **Impression et PDF** (`Ctrl+P`, ou `Cmd+P` sur Mac) : arbre à l’écran, arbre ou éventail des ancêtres, liste des ancêtres, liste des descendants, fiche. En A4 ou A3, sur une feuille ou sur plusieurs à assembler, avec aperçu. Le PDF est créé par la fenêtre d’impression du navigateur. Depuis le menu « Imprimer » du navigateur, Rameau imprime directement ce qui est à l’écran, sur une feuille pour un arbre.
- **Frise chronologique** : dans une fiche, le bouton **Frise** montre la vie de la personne dans l’ordre, avec son âge et, au choix, les événements de ses proches et les repères de l’histoire de France, ou de la Savoie d’avant 1860 pour ceux qui y ont vécu.
- **Une adresse par écran** : chaque vue, fiche, outil et fenêtre a son URL (voir [Adresses](#adresses)), avec les boutons Précédent et Suivant du navigateur.
- **Raccourcis clavier** : flèches pour passer d’une personne à l’autre, une lettre par vue et par outil. La touche `?` affiche la liste.
- **Mode sombre** : l’affichage suit le réglage clair ou sombre du système, et change avec lui.
- **Réglages** (bouton rond en haut à droite) : choix des champs visibles sur les fiches repliées, sites de recherche, langue, installation.
- **Recherche en ligne** (désactivée par défaut, à activer dans les réglages). Sur chaque fiche, des liens vers les recensements de 1836 à 1936 (FranceArchives), Geneanet, FamilySearch et Ancestry, avec le nom, les dates et le lieu déjà remplis ([`src/online-search.js`](src/online-search.js)). Le fichier des décès de l’INSEE (depuis 1970) se cherche dans la fiche, qui se complète en un clic ([`src/deaths.js`](src/deaths.js)) : il faut un compte, car le Worker pose la question à l’[API de matchID](https://matchid.io/link-api) ([`worker/deaths.js`](worker/deaths.js)), dans la limite de 60 recherches par jour et par compte. La presse ancienne se cherche aussi dans la fiche, sans compte : le navigateur interroge l’[API de Gallica](https://api.bnf.fr/fr/api-gallica-de-recherche) (10 recherches par minute), près de la commune et pendant la vie de la personne ([`src/press.js`](src/press.js)). Rien n’est envoyé avant le clic, et rien n’est proposé pour une fiche confidentielle. Les liens ne le sont pas pour une personne peut-être en vie ; le décès se cherche à partir de 60 ans.
- **Nouveautés** : une fenêtre annonce une fois, à ceux qui utilisaient déjà Rameau, ce qui vient d’arriver. Pour en annoncer une autre, ajouter une entrée en tête de [`src/news.js`](src/news.js) ; elle reste dans le menu du compte.
- **Compte** : email et mot de passe, passkeys (Touch ID, Face ID…), double authentification facultative par application (Ente Auth, Google Authenticator…) avec codes de secours. On reste connecté un mois. Mot de passe oublié : un code reçu par email ([Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/)), qui sert aussi à confirmer l’adresse avant de voir les arbres partagés. Les arbres créés ou importés une fois connecté sont enregistrés en ligne.
- **Partage** : le propriétaire d’un arbre en ligne le partage en entier avec des adresses email, en **lecture seule** ou en **partage total** (modifier les fiches et les photos, voir l’historique). Renommer, supprimer et partager restent au propriétaire. Rameau n’envoie pas d’email : la fenêtre donne le lien à transmettre. Les personnes en lecture seule ne reçoivent pas les données marquées confidentielles (`RESN`) ni leurs photos : le serveur les retire comme dans l’export pour partager. Les textes libres ne sont pas relus.

- **Photos et documents** : chaque fiche a sa galerie (photos, actes scannés, PDF). La **photo de profil** se choisit parmi elles et se recadre, sans toucher à l’original ; sans choix, c’est la première photo, jamais un acte. L’export `.zip` contient le GEDCOM et les fichiers.
- **Lecture d’un acte** (connecté) : on dépose un acte n’importe où sur la page, en photo ou en PDF (4 pages au plus). Un registre ouvert sur deux pages est coupé en deux pour être lu en entier, et chaque acte trouvé se traite à son tour. La fenêtre se réduit pendant la lecture : un bandeau la rappelle, et le navigateur demande confirmation avant de fermer l’onglet. Une IA lit le document, Rameau retrouve les personnes déjà dans l’arbre et propose les fiches à créer, les informations manquantes et les liens. Rien n’est enregistré avant validation : chaque valeur se corrige ou se décoche, et l’ajout s’annule en une fois dans l’historique. Un acte tapé se lit bien ; sur une écriture ancienne, des noms et des dates peuvent être faux.
- **Décor de Noël** : des flocons qui tombent derrière la barre du haut et celle du nom (immobiles si le système demande moins d’animations), et un bonnet sur le logo, du 1er décembre au 6 janvier, chaque année ([`src/christmas.js`](src/christmas.js)). Il se coupe dans les réglages, où la case n’apparaît qu’à cette période.
- **Application installable** : Rameau s’installe sur ordinateur et téléphone (Réglages) et s’ouvre sans internet.

## Utiliser Rameau

1. Clique sur le nom de l’arbre en haut à gauche, puis sur **Importer un fichier GEDCOM**, et sélectionne ton fichier `.ged`, `.gdz` ou `.zip`. Un arbre de démonstration est chargé au démarrage.
2. Recherche une personne dans la barre du haut, puis ouvre sa fiche pour consulter ses événements et ses liens familiaux.
3. Choisis **Proches** pour explorer la famille autour d’une personne, ou **Tout l’arbre** pour voir l’ensemble. Le plein écran conserve la recherche et les commandes de navigation.
4. Ajoute une personne avec **Ajouter**, ou modifie une fiche ouverte avec **Modifier** (le crayon d’une section mène directement à ses champs). La fiche se modifie en entier : identité, événements de vie (naissance, baptême avec parrain et marraine, décès, inhumation…), professions et résidences, événements de chaque union (mariages, témoins…), notes et autres données du fichier (sources, identifiants). Une ou plusieurs **sources** s’ajoutent à chaque événement, en choisissant parmi celles déjà utilisées dans l’arbre. Les dates se tapent librement (« 12/03/1890 », « vers 1890 », « entre 1890 et 1895 ») et le formulaire propose des valeurs issues de l’arbre.
5. Dans **Modifier**, sections **Parents** et **Unions**, ajoute ou détache un proche, crée une union (même sans connaître le partenaire) et son mariage, change de partenaire ou supprime une union. Détacher un parent ne concerne que la personne ouverte : ses frères et sœurs gardent le leur.
6. Dans le menu du nom de l’arbre, clique sur **Exporter…**, puis sur **L’arbre seul (GEDCOM)**, pour télécharger le fichier mis à jour.
7. Pour passer d’un arbre à l’autre, clique sur le nom de l’arbre dans la barre du haut.

## Adresses

`/arbre/<arbre>` ouvre un arbre : `exemple`, `local-…` pour un arbre de l’appareil, ou l’identifiant d’un arbre en ligne (lisible par son propriétaire et les personnes avec qui il est partagé). La suite de l’adresse désigne l’écran :

| Adresse | Écran |
| --- | --- |
| `/bienvenue` | Accueil |
| `/autour/I5`, `/ancetres/I5?forme=eventail` (ou `frise`), `/complet`, `/lien/I1/I8` | Proches, ancêtres, tout l’arbre, lien entre deux personnes |
| `/personne/I5`, `/frise`, `/modifier/evenements`, `/photo/1`, `/photo-de-profil` | Fiche, et ses écrans (à la suite de `/personne/I5`) |
| `/personne/I5/ajouter/enfant` | Ajouter un proche : ouvre « Modifier » au bon endroit |
| `/nouvelle-personne`, `/acte`, `/fusion/I1/I9` | Nouvelle fiche, lecture d’un acte, fusion de deux fiches |
| `/outils/dates`, `/parente?qui=I1&pour=I8`, `/verification`, `/a-chercher`, `/listes/noms`, `/statistiques`, `/historique` | Outils |
| `/arbres`, `/partage`, `/export`, `/import`, `/renommer`, `/impression` | Menu des arbres, partage, export, import, nom et suppression de l’arbre, impression |
| `/reglages`, `/raccourcis`, `/nouveautes`, `/compte` | Réglages, raccourcis clavier, nouveautés, menu du compte |
| `/connexion`, `/inscription`, `/securite` | Se connecter, créer un compte, sécurité du compte |
| `/admin`, `/admin/activite`, `/admin/quotas` | Tableau de bord, pour l’administrateur seulement |

`/arbres`, `/reglages`, `/raccourcis`, `/nouveautes`, `/compte` et `/securite` marchent aussi sans `/arbre/…`, sur le dernier arbre ouvert ; `/connexion` et `/inscription`, sur la page d’accueil. Les adresses ne contiennent que des numéros de fiche, jamais de nom : le nom ou le lieu d’une liste est après le `#`, que le navigateur n’envoie pas au serveur. Le format est décrit dans [`src/router.js`](src/router.js), et l’historique du navigateur est tenu par [`src/navigation.js`](src/navigation.js).

## Langues

L’application existe en français, en anglais et en espagnol. La langue se choisit dans les réglages ; changer de langue recharge la page.

- Le code est écrit en français, et chaque texte français est la clé de ses traductions : `` t`Ajouter ${nom}` `` cherche `Ajouter {0}` dans `src/lang/en.js` et `src/lang/es.js`. Un texte qui dépend d’un nombre s’écrit `tn(nombre, '{n} personne', '{n} personnes')`, et `` t`Taille|impression` `` distingue deux sens d’un même mot. Tout est expliqué dans `src/i18n.js`.
- `npm test` échoue si un texte n’a pas ses deux traductions.
- Les mots des dates, affichés et saisis, sont dans `src/date-words.js` ; les liens de parenté, dans `src/relationship.js` (français), `src/kin-words.js` et `src/pages/kin-terms.js`.
- Première visite (`src/language.js`) : l’accueil est en français et propose la langue du navigateur ; les autres adresses s’ouvrent dans la langue du navigateur ; une page du site ouvre l’application dans sa langue.
- Le serveur répond en français, et le navigateur traduit ses messages. Les adresses restent en français.

## Pages du site et référencement

Autour de l’application, des pages ont leur propre HTML, écrit au moment du build (`build/pages.js`) et lisible sans JavaScript : accueil, ouverture d’un GEDCOM, lien de parenté, calendrier républicain, arbre vierge à imprimer, en français, anglais et espagnol, et une page Cent Familles en français.

- Textes : `src/pages/content-fr.js`, `-en.js`, `-es.js`. Adresses et liens du bas de page : `src/pages/footer.js`. Outils : `src/pages/widgets.js` (HTML) et `src/pages/site.js` (navigateur).
- `robots.txt`, `sitemap.xml`, les langues et les balises de partage sont écrits par `src/pages/render.js`. L’adresse officielle de l’accueil et l’interdiction d’indexer `/arbre/…` et les écrans du compte sont dans `public/_headers`.
- Un fichier choisi sur une page passe à l’application par le stockage du navigateur (`src/handoff.js`), puis `/?ouvrir`. `/?creer` ouvre un nouvel arbre.
- Les images d’aperçu des liens (`public/apercu-*.png`, 1200 × 630) se refont avec `node scripts/link-previews.js`.

## Données

Sans compte, tout reste sur ton appareil : le GED est lu par le navigateur et n’est envoyé à aucun serveur. Les arbres enregistrés ou modifiés sont gardés dans IndexedDB, et les préférences dans le stockage local du navigateur.

Quand Rameau rencontre une erreur, le navigateur signale son type, l’écran et l’endroit du code. Le contenu de l’arbre et le texte de l’erreur ne sont jamais envoyés.

Une fois connecté, les arbres créés ou importés sont envoyés compressés (gzip) dans une base [Cloudflare D1](https://developers.cloudflare.com/d1/) et ne sont visibles que par leur propriétaire et les adresses avec qui il les partage. Un arbre déjà enregistré sur l’appareil peut être copié dans le compte depuis le menu des arbres. L’import et l’export GEDCOM restent disponibles dans tous les cas.

Un export GEDCOM en UTF-8 est recommandé. Si ton fichier utilise ANSEL, réexporte-le en UTF-8 depuis ton logiciel de généalogie. L’import est analysé dans un Web Worker. La limite est de 32 Mio et 1 000 000 de champs par GEDCOM. Un GEDZIP est limité à 256 Mio avant décompression et à 256 Mio de fichiers traités après décompression.

### Photos et documents

Le GEDCOM ne contient que des références (`OBJE` / `FILE medias/<identifiant>.jpg`). Les photos sont réduites à 2600 pixels et leurs données de localisation retirées avant l’enregistrement.

- **Arbre local** : les fichiers restent dans le navigateur (IndexedDB, base `rameau-media`).
- **Arbre en ligne** : ils sont envoyés dans Cloudflare R2, avec les mêmes droits que l’arbre. Limites : 10 Mo par fichier, 1 Go par compte et 8 Go au total, pour rester dans l’offre gratuite de R2 (10 Go). Un fichier est compté avant son envoi et jusqu’à son effacement réel.

L’export `.zip` suit la structure GEDZIP (`gedcom.ged` et ses fichiers) et peut être réimporté.

À l’import d’une archive `.gdz` ou `.zip` (256 Mio au plus, décompressée), les fichiers JPEG, PNG, WebP et PDF cités par l’arbre sont gardés, qu’ils soient attachés à une personne, un événement, une famille ou une source. Les autres formats, les fichiers trop gros et les fichiers absents sont signalés.

### Sauvegardes

Chaque arbre en ligne modifié dans la semaine est copié en GEDCOM le dimanche matin, dans un stockage privé (Cloudflare R2). Les 4 dernières versions de chaque arbre sont gardées. Après la suppression d’un arbre, ses copies sont effacées au bout de 30 jours environ. Les photos ne sont pas copiées.

### Lecture des actes

L’image de l’acte et les noms de famille de l’arbre, qui aident à la lecture, sont envoyés à [Workers AI](https://developers.cloudflare.com/workers-ai/) (Cloudflare). Le Worker ne garde ni l’image ni le texte, seulement le nombre de lectures du jour par compte. Le document n’est enregistré que s’il est joint à une fiche.

### Hors ligne

Un service worker (`build/sw.js`, complété au build) garde l’application sur l’appareil. Les arbres locaux restent modifiables sans internet. Les arbres en ligne déjà ouverts sur l’appareil sont consultables en lecture seule, avec les photos déjà vues ; ces copies sont effacées à la déconnexion.

## Développement

Le projet utilise JavaScript sans framework, Vite et Canvas. Les icônes viennent de [Lucide](https://lucide.dev/), les polices sont Atkinson Hyperlegible Next et Bricolage Grotesque (licence OFL), servies par le site. Toutes les couleurs, claires et sombres, sont dans [`src/theme.css`](src/theme.css). Node.js 24 est recommandé.

```sh
npm ci
npm run dev
```

L’adresse du serveur local est affichée par Vite, généralement [http://localhost:5173](http://localhost:5173/). Ce serveur ne fait tourner que la partie navigateur : sans API, l’appli fonctionne comme sans compte.

Pour tester les comptes et le partage, lance le Worker et sa base locale :

```sh
npm run build
npx wrangler d1 migrations apply DB --local
npx wrangler dev --var DEV_ACCESS_EMAIL:moi@example.org   # http://localhost:8787 ; « code par email » prouve cette adresse
```

L’API est dans [`worker/index.js`](worker/index.js) et le schéma de la base dans [`migrations/`](migrations/).

```sh
npm test         # tests node:test (dossier test/)
npm run test:browser  # parcours dans Chromium (dossier e2e/) ; la première fois : npx playwright install chromium
npm run build    # build de production dans dist/
npm run preview  # sert le build localement
```

## Déploiement

Rameau est hébergé sur [Cloudflare Workers](https://developers.cloudflare.com/workers/static-assets/) (ressources statiques, mode application monopage), à l’adresse [rameau.org](https://rameau.org/). La configuration est dans [`wrangler.jsonc`](wrangler.jsonc).

- **Production** : après chaque push sur `main`, Cloudflare Workers Builds lance `npm test && npm run build` puis publie le dossier `dist`. Le workflow GitHub lance les tests, navigateur compris, sur les PR. `npm run check:site` contrôle le site public, à lancer depuis son ordinateur : la protection anti-robots de Cloudflare (Bot Fight Mode) répond 403 aux serveurs de GitHub.
- **Ancienne adresse** : `rameau.mosmant.fr` reste branchée sur le même Worker et renvoie vers `rameau.org`. Les arbres gardés dans un navigateur restent attachés à l’adresse où ils ont été créés : s’il y en a, [`src/move.js`](src/move.js) propose de les transférer d’abord (page `/transfert`, avec leurs photos et leur historique). Ne pas remplacer ce passage par une redirection Cloudflare vers `rameau.org`, qui rendrait ces arbres inaccessibles. En HTTP, la page passe d’abord à la même adresse en HTTPS et l’API ne sert rien.
- **Aperçus de PR** : chaque pull request reçoit une URL d’aperçu (`npm run build` puis `npx wrangler preview`), indiquée par Cloudflare dans la PR. Les tests ne tournent pas sur les aperçus. Ils n’ont accès ni aux vrais arbres ni aux vraies photos : le bloc `previews` de `wrangler.jsonc` leur donne une base D1 (`rameau-apercus`) et un bucket R2 (`rameau-medias-apercus`, 200 Mo au plus) à part, communs à tous les aperçus. Il faut y créer un compte d’essai. La lecture des actes et le code par email n’y marchent pas.
- **Base D1** : la base `rameau` est liée au Worker sous le nom `DB`. Une nouvelle migration (`migrations/*.sql`) s’applique avec `npx wrangler d1 migrations apply DB --remote`, avant de fusionner le code qui en dépend. Pour l’essayer sur l’aperçu de la PR, l’appliquer d’abord à la base des aperçus : `npx wrangler d1 migrations apply DB --remote --config wrangler.preview-migrations.jsonc`.
- **Limites des arbres en ligne** : 20 arbres et 15 Mo compressés par compte, 10 Mo d’historique (les modifications les plus anciennes sont oubliées, au plus tard dix enregistrements après), et plus de nouvel arbre quand la base dépasse 400 Mo sur les 500 Mo gratuits.
- **Photos** : le bucket R2 `rameau-medias` est lié au Worker sous le nom `MEDIA`. Sans cette liaison, l’ajout de photos est masqué pour les arbres en ligne et le reste fonctionne.
- **Tableau de bord** (`/admin`, et menu du compte) : comptes, dernières visites et modifications, activité par jour, place prise ([`worker/admin.js`](worker/admin.js)). Le Worker ne le donne qu’au compte dont l’adresse, confirmée, est celle du secret `ADMIN_EMAIL` (`npx wrangler secret put ADMIN_EMAIL`) ; sans ce secret, personne n’y a accès. Il ne contient ni nom ni contenu d’arbre. L’activité vient de la table `activity` : le nombre de modifications par compte, par heure et par genre, tenu par un déclencheur de la base. Les quotas gratuits de Cloudflare, communs à tout le compte, et la part de Rameau sont lus par [`worker/quotas.js`](worker/quotas.js) avec le secret `CLOUDFLARE_STATS_TOKEN` : un jeton Cloudflare limité à la permission **Account Analytics : Read**. Sans lui, le reste s’affiche quand même.
- **Logs** : les requêtes de l’API et les erreurs sont gardées 7 jours dans le tableau de bord Cloudflare (Worker `rameau`, onglet **Observability**). Les paramètres des adresses, qui contiennent des noms d’arbres, sont masqués.
- **Alertes** : [Workers Issues](https://developers.cloudflare.com/workers/observability/issues/) regroupe les erreurs du Worker, des sauvegardes et des navigateurs, et envoie un email à la première apparition d’un problème, puis seulement s’il revient après 7 jours de calme. Les erreurs des aperçus n’alertent pas. Les passages de robots que Cloudflare juge sans danger (« Potential vulnerability scan … low risk ») restent dans le tableau de bord, sans email. L’email explique le problème en français simple ([`alertes/explain.js`](alertes/explain.js)) : un nouveau lieu dans `src/error-kinds.js` ou un nouveau libellé de `logError` s’y ajoute aussi. La notification Cloudflare « Rameau : erreur » appelle le Worker `rameau-alertes` ([`alertes/`](alertes/)), qui envoie l’email depuis alerte@rameau.org (Cloudflare Email Sending, gratuit vers une adresse vérifiée) : les emails envoyés directement par Cloudflare n’arrivaient pas. Ce Worker ne se déploie pas avec le site : `npx wrangler deploy -c alertes/wrangler.jsonc`. L’adresse de réception est son secret `TO`. Tout ce qui est écrit avec `console.error` ou renvoyé en 5xx devient une alerte : ne jamais y mettre un nom, une adresse email ou un extrait d’arbre, et passer par `logError` ([`worker/http.js`](worker/http.js)).
- **Erreurs du navigateur** : [`src/error-report.js`](src/error-report.js) envoie à `/api/errors` le type de l’erreur, l’écran ou l’action concernée et la position dans le code. Du message, il ne garde que la formule connue (« Cannot read properties of undefined (reading …) »), sans ce qu’elle cite : un message inconnu n’est pas envoyé. Un `catch` qui affiche une erreur à la personne appelle aussi `reportError(error, lieu)` ; les lieux sont dans [`src/error-kinds.js`](src/error-kinds.js). Les pannes de connexion et les refus normaux du serveur ne sont pas signalés. Dans un navigateur trop ancien pour Rameau, l’accueil le dit et rien n’est signalé ([`public/start.js`](public/start.js)) : une fonction récente du navigateur dont l’application a besoin pour s’ouvrir s’ajoute à la liste de ce fichier. L’adresse étant ouverte à tous, au plus 5 genres d’erreurs nouveaux par jour deviennent une alerte ; les suivants restent dans les logs (« sans alerte »). Pour retrouver la ligne du code source, sur le commit déployé : `node scripts/locate-error.js main-DTJU74np.js:1:2345`.
- **Revenir en arrière sur toute la base** : [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) de D1 est toujours actif et remonte à 7 jours sur l’offre gratuite. `npx wrangler d1 time-travel info rameau --timestamp <date>` montre le point de retour, et `npx wrangler d1 time-travel restore rameau --timestamp <date>` remplace **toute** la base (arbres et comptes de tout le monde).
- **Sauvegarde hebdomadaire** : [`worker/backups.js`](worker/backups.js), lancé par un Cron Trigger le dimanche entre 3 h et 6 h UTC, copie les arbres modifiés dans `rameau-medias`, sous `sauvegardes/<arbre>/<date>-r<révision>.ged.gz` (1,5 Go au plus). Pour récupérer un seul arbre : télécharger le fichier depuis R2 dans le tableau de bord, le décompresser (`gunzip`), puis importer le `.ged` dans Rameau. Le nom de l’arbre et l’adresse de son propriétaire sont dans les métadonnées du fichier. La migration `0007` est nécessaire.
- **Lecture des actes** : le Worker utilise Workers AI par la liaison `AI` ([`worker/acts.js`](worker/acts.js)). Un acte d’une page consomme environ 600 neurones, soit une quinzaine d’actes par jour (une double page : environ 1 500, estimation) dans les 10 000 neurones gratuits, partagés par tous les comptes. Sur l’offre Workers gratuite, la lecture s’arrête jusqu’au lendemain une fois ce quota atteint, sans frais. Le Worker limite aussi chaque compte à 40 appels par jour (un par document, plus un par acte lu). La migration `0005` est nécessaire.
- **Connexion** : comptes gérés par le Worker (`worker/auth.js`, tables `sessions`, `passkeys`, `recovery_codes`…). Le navigateur étire le mot de passe (PBKDF2, 600 000 tours) avant de l’envoyer, le serveur le resale (10 000 tours) pour rester dans le temps de calcul de Workers Free. Session d’un mois dans un cookie `HttpOnly`, essais ratés freinés par adresse et par réseau (10 et 50 par quart d’heure), demandes de connexion par passkey par réseau (60 par quart d’heure), codes de double authentification par compte (5 par quart d’heure, 20 par jour). L’application Cloudflare Access « Rameau » ne protège que `rameau.org/api/auth/email` (et la même page à l’ancienne adresse), avec une session immédiate : chaque passage demande un code. Le Worker vérifie son jeton (`ACCESS_TEAM_DOMAIN` et `ACCESS_AUD`). Sur les aperçus de PR, le code par email ne marche pas, le mot de passe si.

Le déploiement passe par Cloudflare. GitHub Actions exécute seulement les tests.
