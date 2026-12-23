// Explique une alerte en français simple à partir de son titre, seul détail que Cloudflare donne sur l'erreur.
// Les noms et les lieux des erreurs de navigateur viennent de src/error-kinds.js.

export const places = {
  import: 'l’import d’un fichier', open: 'l’ouverture d’un arbre', save: 'l’enregistrement d’un arbre ou d’une fiche',
  media: 'l’ajout ou l’affichage d’une photo ou d’un document', portrait: 'le choix d’une photo de profil', act: 'la lecture d’un acte',
  merge: 'la fusion de fiches', link: 'l’ajout d’un lien de famille', history: 'la consultation de l’historique',
  account: 'la connexion ou la gestion du compte', move: 'le déménagement des arbres vers la nouvelle adresse', share: 'le partage d’un arbre',
  rename: 'le changement de nom d’un arbre', home: 'une visite de l’accueil', tree: 'la consultation d’un arbre',
  person: 'la consultation d’une fiche', edit: 'la modification d’une fiche', tools: 'l’utilisation des outils de l’arbre',
  print: 'la préparation d’une impression', page: 'l’affichage d’une page',
};

function browserCause(name) {
  if (name.startsWith('CSP ')) return 'Les règles de sécurité du site ont bloqué un élément de la page.';
  if (name.startsWith('HTTP ')) return 'Le serveur a refusé une demande que la page avait mal formulée.';
  if (['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'URIError', 'InternalError'].includes(name)) {
    return 'Le code de la page est tombé sur une situation qu’il ne savait pas traiter.';
  }
  return 'Une opération a échoué dans le navigateur. La cause peut être dans Rameau ou dans le navigateur lui-même.';
}

const serverErrors = [
  ['Lecture d’acte impossible', 'la lecture d’un acte a échoué', 'L’intelligence artificielle qui lit les actes n’a pas répondu comme prévu. La personne n’a pas obtenu la lecture de son document.'],
  ['Sauvegarde impossible', 'une sauvegarde automatique a échoué', 'La copie de secours hebdomadaire d’au moins un arbre n’a pas pu être faite. L’arbre en ligne n’est pas touché par cette étape.'],
  ['Jeton Access illisible', 'un code reçu par email n’a pas pu être vérifié', 'Le serveur n’a pas pu contrôler la preuve d’adresse email donnée par Cloudflare. Un mot de passe oublié ou une confirmation d’adresse a pu échouer.'],
  ['Erreur du serveur', 'le serveur a rencontré une erreur', 'Une demande envoyée par la page n’a pas abouti. La personne a vu « Erreur du serveur. Réessaie plus tard. »'],
];

const browserError = /^Erreur dans le navigateur : (.+?) \((\w+)\)(?: : (.+))?$/;

/** Ce que le titre dit de l'erreur elle-même : des lignes « nom : valeur ». */
export function errorLines(title) {
  const browser = browserError.exec(title);
  if (browser) {
    // Un message inconnu n'est pas envoyé par le navigateur : il pourrait citer un nom de l'arbre.
    return [['Type d’erreur', browser[1]], ['Message d’erreur', browser[3] ?? (/^(?:CSP|HTTP) /.test(browser[1]) ? '' : 'non transmis, il pourrait citer des données de l’arbre')]].filter(([, value]) => value);
  }
  // Écrit par logError (worker/http.js) : « libellé : TypeError: message · at fonction ».
  const logged = /^[^:]+ : (\w*Error)(?:: (.+?))?(?: · at (.+))?$/.exec(title);
  if (logged) return [['Type d’erreur', logged[1]], ['Message d’erreur', logged[2] ?? 'non transmis, il pourrait citer des données de l’arbre'], ['Fonction', logged[3]]].filter(([, value]) => value);
  // Cloudflare sépare le type, le message et la fonction des autres erreurs par des points médians.
  const [, type, message, where] = /^(?:(\w+) · )?(.+?)(?: · at (.+))?$/.exec(title) ?? [];
  return [['Type d’erreur', type], ['Message d’erreur', message ?? title], ['Fonction', where]].filter(([, value]) => value);
}

/** { summary, details } : une phrase courte pour l'objet, puis ce qu'on sait de l'erreur. */
export function explain(title) {
  const browser = browserError.exec(title);
  if (browser) {
    const during = places[browser[2]] ?? 'l’utilisation du site';
    return { summary: `erreur pendant ${during}`, details: `Une erreur s’est produite dans le navigateur d’une personne, pendant ${during}. ${browserCause(browser[1])}` };
  }
  const scan = /^Potential vulnerability scan · (.+) · (.+) risk$/.exec(title);
  if (scan) {
    return {
      summary: 'tentative d’intrusion à vérifier',
      details: `Un robot a cherché une faille connue sur le site (famille « ${scan[1]} »). Cloudflare juge ce passage plus risqué que les essais habituels (niveau « ${scan[2]} »). Cela ne prouve pas qu’il a obtenu quelque chose, mais mérite une vérification rapide.`,
    };
  }
  const known = serverErrors.find(([label]) => title.includes(label));
  if (known) return { summary: known[1], details: known[2] };
  const status = /HTTP (5\d\d)/.exec(title);
  if (status) return { summary: `le serveur a répondu par une erreur ${status[1]}`, details: 'Une demande envoyée au serveur de Rameau n’a pas abouti.' };
  return { summary: 'erreur inattendue', details: 'Le serveur de Rameau a signalé une erreur que cet email ne sait pas encore expliquer. Le message technique ci-dessous en dit plus.' };
}
