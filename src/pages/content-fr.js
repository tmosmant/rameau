import { gedcomTool, kinshipTable, kinshipTool, printTool, republicanTables, republicanTool } from './widgets.js';

// title: 60 characters at most, description: 155, so that search engines show them whole.
export default {
  gedcom: {
    title: 'Ouvrir un fichier GEDCOM (.ged) en ligne, gratuitement',
    description: 'Ouvre un fichier GEDCOM dans ton navigateur et vois l’arbre tout de suite. Gratuit, sans compte, et le fichier reste sur ton appareil.',
    heading: 'Ouvrir un fichier GEDCOM en ligne',
    lead: 'Choisis ton fichier .ged : l’arbre s’affiche aussitôt. Sans compte, rien n’est installé et le fichier n’est pas envoyé sur internet.',
    tool: gedcomTool('fr'),
    body: `<p class="note">Si tu es connecté à ton compte Rameau, l’arbre ouvert est aussi enregistré dans ton compte.</p>
      <p><a href="/arbre/exemple">Voir d’abord un arbre d’exemple</a></p>
      <h2>Qu’est-ce qu’un fichier GEDCOM ?</h2>
      <p>C’est le format d’échange de la généalogie. Un fichier .ged contient les personnes, les dates, les lieux, les liens de famille, les notes et les sources, sous forme de texte. Presque tous les logiciels et les sites de généalogie savent en écrire un, ce qui permet de changer d’outil sans tout retaper.</p>
      <h2>Ce que Rameau sait lire</h2>
      <ul><li>Les fichiers <strong>.ged</strong> en GEDCOM 5.5.1 et 7, jusqu’à 32 Mo.</li>
        <li>Les archives <strong>.gdz</strong> (GEDZIP) et <strong>.zip</strong>, avec leurs photos, jusqu’à 256 Mo.</li>
        <li>Les accents des anciens fichiers Windows. Seul l’encodage ANSEL n’est pas lu : dans ce cas, refais l’export en choisissant UTF-8.</li></ul>
      <p>Les lignes illisibles et les liens qui ne mènent nulle part sont signalés à l’ouverture.</p>
      <h2>Et après l’avoir ouvert ?</h2>
      <p>Tu peux chercher une personne, parcourir l’arbre, corriger une fiche, ajouter des proches, <a href="/arbre-genealogique-a-imprimer">imprimer un éventail</a>, puis réexporter un fichier .ged à jour. Ton fichier de départ n’est jamais modifié.</p>
      <h2>Questions fréquentes</h2>
      <h3>Je n’ai qu’un fichier d’un vieux logiciel, pas un .ged</h3>
      <p>Il faut l’exporter depuis ce logiciel : cherche « GEDCOM » dans ses menus, souvent sous « Fichier » ou « Exporter ». Pour Cent Familles, <a href="/cent-familles">lis cette page</a>.</p>
      <h3>Les photos ne s’affichent pas</h3>
      <p>Un fichier .ged seul ne contient que le nom des photos. Mets-le dans un .zip avec les images, ou exporte un .gdz si ton logiciel le propose.</p>`,
  },
  kinship: {
    title: 'Calculer un lien de parenté : cousin germain, issu de germain…',
    description: 'Cousin germain, issu de germain, grand-oncle ? Dis quel ancêtre vous avez en commun, et vois le lien de parenté et son degré. Gratuit.',
    heading: 'Calculer un lien de parenté',
    lead: 'Trouve l’ancêtre le plus proche que vous avez en commun, puis dis ce qu’il est pour chacun de vous.',
    tool: kinshipTool('fr'),
    body: `<h2>Tableau des liens de parenté</h2>
      <p>Chaque case dit ce que l’autre personne est pour toi. Les noms sont au masculin.</p>
      ${kinshipTable('fr')}
      <h2>Cousin germain, issu de germain, petit-cousin</h2>
      <ul><li><strong>Cousins germains</strong> : vos parents sont frères ou sœurs. Vous avez les mêmes grands-parents.</li>
        <li><strong>Cousins issus de germains</strong> : vos parents sont cousins germains. Vous avez les mêmes arrière-grands-parents. On dit aussi « petits-cousins ».</li>
        <li><strong>Cousins au 3e degré</strong> : vos grands-parents sont cousins germains. On continue ainsi, un degré par génération.</li></ul>
      <p>L’enfant de ton cousin germain n’a pas de nom consacré : c’est le « fils d’un cousin germain ». Certaines familles l’appellent « neveu à la mode de Bretagne ».</p>
      <h2>Comment compter les degrés</h2>
      <p><strong>En droit civil</strong>, on compte les générations en remontant de toi à l’ancêtre commun, puis en redescendant jusqu’à l’autre personne. Des cousins germains sont donc au 4e degré : deux générations de chaque côté.</p>
      <p><strong>En droit canonique</strong>, l’ancien compte de l’Église ne retient que le côté le plus long. Les mêmes cousins germains y sont au 2e degré. C’est ce compte qu’on trouve dans les dispenses de mariage des anciens registres paroissiaux.</p>
      <h2>Dans un vrai arbre, c’est automatique</h2>
      <p>Rameau trouve seul le lien entre deux personnes de ton arbre, même par alliance, et montre le chemin de l’une à l’autre. <a href="/arbre/exemple/outils/parente?qui=I2&amp;pour=I8">Essaie avec l’arbre d’exemple</a>.</p>`,
  },
  republican: {
    title: 'Convertir une date du calendrier républicain',
    description: 'Convertis une date républicaine, comme 12 germinal an VI, en date grégorienne, et l’inverse. Avec les tableaux des mois et des années I à XIV.',
    heading: 'Convertir une date du calendrier républicain',
    lead: 'Choisis une date lue dans un acte : sa date dans notre calendrier s’affiche, avec le jour de la semaine. L’inverse marche aussi.',
    tool: republicanTool('fr'),
    body: `<h2>Tableaux de correspondance</h2>
      <p>L’année commence autour du 22 septembre. Elle ne tombe pas toujours le même jour : les dates des mois changent d’un jour ou deux selon l’année.</p>
      ${republicanTables('fr')}
      <h2>Un calendrier utilisé de 1793 à 1805</h2>
      <p>La Convention l’adopte en octobre 1793 et fait partir l’an I du 22 septembre 1792, jour de la proclamation de la République. Les actes d’état civil l’emploient jusqu’au 10 nivôse an XIV, soit le 31 décembre 1805. Le lendemain, la France revient au calendrier grégorien.</p>
      <h2>Lire une date dans un acte</h2>
      <ul><li>Chaque mois compte 30 jours, en trois <strong>décades</strong> de dix jours.</li>
        <li>L’année finit par 5 <strong>jours complémentaires</strong>, ou 6 en l’an III, VII et XI. On les appelle aussi « sans-culottides ».</li>
        <li>L’année est souvent écrite en toutes lettres : « l’an six de la République ».</li>
        <li>Les mois d’une même saison riment : vendémiaire, brumaire et frimaire pour l’automne ; nivôse, pluviôse et ventôse pour l’hiver ; germinal, floréal et prairial pour le printemps ; messidor, thermidor et fructidor pour l’été.</li></ul>
      <h2>Dans Rameau, écris la date comme dans l’acte</h2>
      <p>Tape « 12 germinal an VI » dans une fiche : Rameau comprend la date et la range à sa place. <a href="/?creer">Crée ton arbre</a> ou <a href="/ouvrir-fichier-gedcom">ouvre un fichier GEDCOM</a>.</p>`,
  },
  print: {
    title: 'Arbre généalogique vierge à imprimer : éventail ou arbre',
    description: 'Imprime un arbre généalogique vierge, en éventail ou en arbre, de 3 à 6 générations, en A4 ou A3. Gratuit, sans inscription.',
    heading: 'Arbre généalogique vierge à imprimer',
    lead: 'Choisis la forme, le nombre de générations et le papier, puis imprime. La fenêtre d’impression permet aussi de l’enregistrer en PDF.',
    tool: printTool('fr'),
    body: `<h2>Éventail ou arbre ?</h2>
      <p><strong>L’éventail</strong> tient beaucoup de monde sur une feuille et montre d’un coup d’œil les branches vides. <strong>L’arbre</strong> laisse plus de place pour écrire les dates. Pour 6 générations, prends du papier A3.</p>
      <h2>À quoi servent les numéros ?</h2>
      <p>C’est la numérotation <strong>Sosa-Stradonitz</strong>, la plus utilisée en généalogie. Tu portes le numéro 1. Le père d’une personne a le double de son numéro, et la mère le double plus un : ton père est le 2, ta mère le 3, ton grand-père maternel le 6.</p>
      <table><thead><tr><th scope="col">Génération</th><th scope="col">Numéros</th><th scope="col">Personnes</th></tr></thead><tbody>
        <tr><th scope="row">Parents</th><td>2 et 3</td><td>2</td></tr><tr><th scope="row">Grands-parents</th><td>4 à 7</td><td>4</td></tr>
        <tr><th scope="row">Arrière-grands-parents</th><td>8 à 15</td><td>8</td></tr><tr><th scope="row">Arrière-arrière-grands-parents</th><td>16 à 31</td><td>16</td></tr>
        <tr><th scope="row">6e génération</th><td>32 à 63</td><td>32</td></tr></tbody></table>
      <h2>Imprimer un arbre déjà rempli</h2>
      <p>Avec Rameau, tu saisis ta famille une fois et l’éventail se remplit tout seul, jusqu’à 8 générations, en A4 ou en A3, sur une feuille ou sur plusieurs à assembler. <a href="/arbre/exemple/ancetres/I8?forme=eventail">Regarde l’éventail d’exemple</a>.</p>
      <div class="actions"><a class="home-main" href="/?creer">Créer mon arbre</a><a class="home-second" href="/ouvrir-fichier-gedcom">Ouvrir un fichier GEDCOM</a></div>`,
  },
  centfamilles: {
    title: 'Cent Familles : reprendre ton arbre dans Rameau',
    description: 'Tu utilisais le logiciel Cent Familles ? Exporte ton arbre en GEDCOM et retrouve-le dans Rameau : témoins, parrains, heures et mariages compris.',
    heading: 'Reprendre un arbre de Cent Familles',
    lead: 'Rameau lit les fichiers GEDCOM exportés par Cent Familles, avec les champs propres à ce logiciel. Ton travail n’est pas perdu.',
    tool: gedcomTool('fr'),
    body: `<h2>En trois étapes</h2>
      <ol><li>Dans Cent Familles, exporte ton arbre au format GEDCOM. Tu obtiens un fichier qui finit par .ged.</li>
        <li>Choisis ce fichier ci-dessus. L’arbre s’ouvre dans le navigateur, sans être envoyé si tu n’as pas de compte.</li>
        <li>Enregistre-le sur ton appareil, ou crée un compte pour le retrouver partout.</li></ol>
      <h2>Ce qui est repris</h2>
      <p>En plus des noms, des dates, des lieux, des notes et des sources, Rameau affiche et permet de modifier :</p>
      <ul><li>les parrains et marraines, et les témoins ;</li><li>l’heure de naissance, le poids et la taille ;</li><li>les circonstances du décès ;</li>
        <li>les mariages civil et religieux d’un même couple ;</li><li>les lieux écrits « Département, Ville », remis dans le bon ordre.</li></ul>
      <h2>Ce qui change</h2>
      <p>Rameau s’ouvre dans le navigateur, sur ordinateur, tablette ou téléphone : il n’y a rien à installer. Il est gratuit, et tu peux réexporter ton arbre en GEDCOM quand tu veux.</p>
      <h3>Je n’ai plus que le fichier .ged</h3>
      <p>Il suffit. Tu n’as pas besoin de remettre Cent Familles en marche.</p>
      <h3>Un champ manque ?</h3>
      <p>Les données que Rameau n’affiche pas à leur place restent dans le fichier et ressortent à l’export.</p>
      <p class="note">Rameau est un projet indépendant, sans lien avec l’éditeur de Cent Familles.</p>`,
  },
};
