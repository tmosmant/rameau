// The home page, at /bienvenue: what Rameau is, and the ways in.
// Its picture is the example tree drawn as a map of lines: one line for each life, from left to right along the years.

import { language, t } from './i18n.js';
import { siteFooter } from './pages/footer.js';

export const at = year => Math.round(70 + (year - 1925) * 12.1);
const edge = 1400;
const bend = (x1, y1, x2, y2) => `C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;

// id, name, tone, birth, death, then the heights of the line: where it starts, where it runs, and where it goes once married.
const lives = [
  { id: 'I1', name: 'André Moreau', tone: 'past', birth: 1928, death: 2005, y: 60 },
  { id: 'I2', name: 'Lucie Bernard', tone: 'past', birth: 1931, death: 2014, y: 122, wedding: 1954, after: 74 },
  { id: 'I3', name: 'Henri Laurent', tone: 'past', birth: 1930, death: 2009, y: 252, wedding: 1957, after: 300 },
  { id: 'I4', name: 'Jeanne Petit', tone: 'past', birth: 1934, death: 2018, y: 314 },
  { id: 'I5', name: 'Philippe Moreau', tone: 'past', birth: 1958, from: 74, y: 150, wedding: 1984, after: 180 },
  { id: 'I6', name: 'Catherine Laurent', tone: 'past', birth: 1961, from: 300, y: 224, wedding: 1984, after: 194 },
  { id: 'I7', name: 'Mathieu Moreau', tone: 'side', birth: 1986, from: 180, y: 120 },
  { id: 'I9', name: 'Thomas Moreau', tone: 'side', birth: 1994, from: 194, y: 234 },
  { id: 'I8', name: 'Élise Moreau', tone: 'now', birth: 1990, from: 194, y: 268 },
];
const weddings = [
  { year: 1954, top: 60, bottom: 74, label: 42 },
  { year: 1957, top: 300, bottom: 314, label: 343 },
  { year: 1984, top: 180, bottom: 194, label: 215, after: true },
];

const french = {
  open: name => t`Ouvrir la fiche de ${name}, dans l’arbre d’exemple`, wedding: t`Mariage`,
  map: t`Trois générations de l’arbre d’exemple, de 1928 à aujourd’hui`,
};

export function lifeMap(words = french) {
  const years = Array.from({ length: 10 }, (_, index) => 1930 + index * 10).map(year =>
    `<g class="map-year"><path d="M${at(year)} 24V352"/><text x="${at(year)}" y="374">${year}</text></g>`).join('');
  const lines = lives.map(({ id, name, tone, birth, death, from, y, wedding, after }) => {
    const start = at(birth), end = death ? at(death) : edge;
    const settled = from === undefined ? start : start + 62;
    const path = [`M${start} ${from ?? y}`, from === undefined ? '' : bend(start, from, settled, y),
      wedding ? `H${at(wedding) - 60}${bend(at(wedding) - 60, y, at(wedding) - 8, after)}` : '', `H${end}`].join('');
    const finalY = after ?? y;
    return `<a class="map-life is-${tone}" href="/arbre/exemple/personne/${id}" aria-label="${words.open(name)}">
      <path class="map-touch" d="${path}"/><path class="map-line" d="${path}"/>
      ${death ? `<path class="map-end" d="M${end} ${finalY - 9}V${finalY + 9}"/>` : ''}
      <circle cx="${start}" cy="${from ?? y}" r="6"/>
      <text x="${from === undefined ? start - 6 : settled + 8}" y="${y - 13}"><tspan>${name}</tspan> ${death ? `${birth} – ${death}` : birth}</text></a>`;
  }).join('');
  const stations = weddings.map(({ year, top, bottom, label, after }) => `<g class="map-wedding"><rect x="${at(year) - 9}" y="${top - 9}" width="18" height="${bottom - top + 18}" rx="9"/>
    <text x="${at(year) + (after ? -12 : 9)}" y="${label}"${after ? ' class="is-after"' : ''}>${words.wedding}, ${year}</text></g>`).join('');
  return `<div class="home-map-wrap"><div class="home-map" tabindex="0" role="group" aria-label="${words.map}">
    <svg viewBox="0 0 1366 384"><defs><clipPath id="map-time"><rect y="-20" width="1366" height="424"/></clipPath></defs>
      ${years}<g clip-path="url(#map-time)">${lines}${stations}</g>
      <g class="map-now" aria-hidden="true"><path d="M0 24V352"/><rect x="-27" y="0" width="54" height="25" rx="12.5"/><text y="17.5"></text></g></svg></div></div>`;
}

function fanPicture() {
  const point = (radius, angle) => [150 + radius * Math.sin(angle), 152 - radius * Math.cos(angle)].map(value => value.toFixed(1));
  const rings = [[42, 74, 2], [76, 108, 4], [110, 146, 8]];
  const tones = ['a', 'b', 'c', 'd'];
  return `<svg viewBox="0 0 300 156" aria-hidden="true">${rings.map(([inner, outer, count]) => Array.from({ length: count }, (_, index) => {
    const from = -Math.PI / 2 + index * Math.PI / count + 0.012, to = from + Math.PI / count - 0.024;
    return `<path class="${count === 2 ? 'is-parent' : `is-${tones[Math.floor(index * 4 / count)]}`}" d="M${point(outer, from)}A${outer} ${outer} 0 0 1 ${point(outer, to)}L${point(inner, to)}A${inner} ${inner} 0 0 0 ${point(inner, from)}Z"/>`;
  }).join('')).join('')}<circle class="is-root" cx="150" cy="152" r="39"/></svg>`;
}

const kinPicture = `<div class="home-kin"><p>${t`Lucie Bernard est la <strong>grand-mère</strong> d’Élise Moreau.`}</p>
  <ol><li>Lucie</li><li>Philippe</li><li>Élise</li></ol></div>`;
const list = rows => `<dl class="home-list">${rows.map(([when, what, tone]) => `<div class="is-${tone}"><dt>${when}</dt><dd>${what}</dd></div>`).join('')}</dl>`;
const lifePicture = list([['1928', t`Naissance à Tours`, 'a'], ['1954', t`Mariage avec Lucie`, 'b'], ['1958', t`Naissance de Philippe`, 'c'], ['2005', t`Décès, à 77 ans`, 'a']]);
const dayPicture = list([[t`19 janv.`, t`Anniversaire de Philippe`, 'a'], [t`6 juin`, t`Anniversaire de Catherine`, 'c'], [t`23 juin`, t`Noces de Philippe et Catherine`, 'b']]);

// The record stays in French whatever the language: it is a French one, and its marked words are the ones found below.
const actPicture = icon => `<div class="home-act"><blockquote lang="fr">Le <mark>douze mars mil neuf cent vingt-huit</mark> est né à <mark>Tours</mark> André, de <mark>Gustave Moreau</mark>, charron, et de <mark>Berthe Lefèvre</mark>, couturière, son épouse…</blockquote>
  <ul>${[t`Naissance : 12 mars 1928, à Tours`, t`Père : Gustave Moreau, charron`, t`Mère : Berthe Lefèvre, couturière`].map(found => `<li>${icon('check')} ${found}</li>`).join('')}</ul></div>`;

export function homeMarkup(icon) {
  const stop = (href, picture, title, text, link, note = '') => `<section class="home-stop">
      <div class="home-stop-words"><h2>${title}</h2><p>${text}</p>${note && `<p class="home-note">${note}</p>`}<a href="${href}">${link} ${icon('arrow-right')}</a></div>
      <div class="home-picture">${picture}</div>
    </section>`;
  return `<section id="welcome" class="home" aria-labelledby="welcome-title" hidden>
    <div class="home-hero">
      <header class="home-top">
        <div class="snow" aria-hidden="true"></div>
        <div class="brand"><div class="brand-icon">${icon('sprout')}</div><span>Rameau<span class="brand-dot">.</span></span></div>
        <div class="home-doors">
          <button id="welcome-language" type="button" class="home-second" hidden>${icon('languages')} <span></span></button>
          <a id="welcome-sign-in" class="home-second" href="/api/auth/login">${icon('log-in')} ${t`Se connecter`}</a>
        </div>
      </header>
      <div class="home-words">
        <h1 id="welcome-title">${t`Ton arbre généalogique, simple et gratuit`}</h1>
        <div>
          <p class="home-lead">${t`Ajoute tes parents, tes grands-parents, tes cousins, avec leurs photos et leurs histoires. Tu peux commencer tout de suite, même sans compte.`}</p>
          <p id="welcome-notice" class="home-notice" role="status" hidden></p>
          <div class="home-actions">
            <button id="welcome-continue" type="button" class="home-main" hidden>${icon('arrow-right')} <span></span></button>
            <button id="welcome-new" type="button" class="home-main">${t`Créer mon arbre`}</button>
            <button id="welcome-import" class="home-second" type="button">${t`Importer un arbre (GEDCOM)`}</button>
            <button id="welcome-guest" class="home-plain" type="button">${t`Voir un exemple`}</button>
          </div>
        </div>
      </div>
      ${lifeMap()}
    </div>
    <div class="home-stops">
      ${stop('/arbre/exemple/acte', actPicture(icon), t`Un acte en photo, et l’arbre se complète`, t`Dépose la photo ou le PDF d’un acte : Rameau déchiffre le texte et te propose les noms, les dates et les liens à ajouter. Tu corriges ce qu’il faut, et rien ne s’ajoute sans ton accord.`, t`Lire un acte`, t`Ton document sert uniquement à cette lecture : l’outil qui le lit ne le garde pas, et il n’entraîne aucune IA. Il faut un compte gratuit. Sur une écriture ancienne, vérifie chaque nom.`)}
      ${stop('/arbre/exemple/ancetres/I8?forme=eventail', fanPicture(), t`Tous tes ancêtres d’un coup d’œil`, t`L’éventail donne une couleur à chaque grand-parent. Les cases vides montrent où chercher, et il s’imprime en grand.`, t`Voir l’éventail`)}
      ${stop('/arbre/exemple/outils/parente?qui=I2&pour=I8', kinPicture, t`Qui est qui, au juste ?`, t`Choisis deux personnes : Rameau trouve leur lien de parenté et montre le chemin de l’une à l’autre.`, t`Chercher un lien`)}
      ${stop('/arbre/exemple/personne/I1/frise', lifePicture, t`Une vie, dans l’ordre`, t`Naissance, mariage, enfants : la frise d’André se lit d’un trait, avec l’histoire de France en regard.`, t`Lire la frise d’André`)}
      ${stop('/arbre/exemple/outils/dates', dayPicture, t`Les dates à fêter`, t`Les anniversaires et les noces de l’année à venir, pour ne plus en manquer un.`, t`Voir les dates`)}
    </div>
    <div class="home-own">
      <h2>${t`Tes arbres t’appartiennent`}</h2>
      <div>
        <h3>${t`Sans compte`}</h3>
        <p>${t`Tout reste dans ce navigateur, rien n’est envoyé. Pense à exporter ton arbre : si tu vides les données du navigateur, il est perdu.`}</p>
      </div>
      <div>
        <h3>${t`Avec un compte`}</h3>
        <p>${t`Tes arbres te suivent sur tous tes appareils, et tu les partages avec tes proches. Un email et un mot de passe suffisent, ou une passkey (Touch ID, Face ID).`}</p>
      </div>
      <p class="home-format">${t`C’est gratuit dans les deux cas. Tu importes et tu exportes tes fichiers GEDCOM, le format que lisent tous les logiciels de généalogie.`}</p>
    </div>
    ${siteFooter(language)}
  </section>`;
}
