// The home page, at /bienvenue: what Rameau is, and the ways in.

// Three generations of the example tree, then those still to be found.
const people = [
  ['I8', 'Élise Moreau', '1990', 'rose', 320, 432, 196],
  ['I5', 'Philippe', '1958', 'sage', 176, 304, 164],
  ['I6', 'Catherine', '1961', 'rose', 464, 304, 164],
  ['I1', 'André', '1928 – 2005', 'sage', 84, 176, 140],
  ['I2', 'Lucie', '1931 – 2014', 'rose', 241, 176, 140],
  ['I3', 'Henri', '1930 – 2009', 'sage', 399, 176, 140],
  ['I4', 'Jeanne', '1934 – 2018', 'rose', 556, 176, 140],
];
const parents = [[0, 1, 2], [1, 3, 4], [2, 5, 6]];
const cardHeight = 58;

function heroTree() {
  const curve = (x1, y1, x2, y2) => `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`;
  const generation = index => index === 0 ? 0 : index < 3 ? 1 : 2;
  const links = parents.flatMap(([child, ...both]) => both.map(parent => {
    const [, , , , x1, y1] = people[child], [, , , , x2, y2] = people[parent];
    return `<path class="home-link g${generation(child)}" pathLength="1" d="${curve(x1, y1 - cardHeight / 2, x2, y2 + cardHeight / 2)}"/>`;
  }));
  const unknown = people.slice(3).flatMap(([, , , , x, y]) => [x - 36, x + 36].map(at => `<g class="home-unknown">
    <path d="${curve(x, y - cardHeight / 2, at, 78)}"/><circle cx="${at}" cy="58" r="19"/><text x="${at}" y="64">?</text></g>`));
  const cards = people.map(([id, name, years, tone, x, y, width], index) => `<a class="home-person is-${tone} g${generation(index)}" href="/arbre/exemple/personne/${id}" aria-label="Ouvrir la fiche de ${name}, dans l’arbre d’exemple">
    <g><rect x="${x - width / 2}" y="${y - cardHeight / 2}" width="${width}" height="${cardHeight}" rx="14"/>
    <circle cx="${x - width / 2 + 28}" cy="${y}" r="17"/><text class="home-initial" x="${x - width / 2 + 28}" y="${y + 5.5}">${name[0]}</text>
    <text class="home-name" x="${x - width / 2 + 54}" y="${y - 2}">${name}</text><text class="home-years" x="${x - width / 2 + 54}" y="${y + 15}">${years}</text></g></a>`);
  return `<svg class="home-tree" viewBox="0 0 640 476" role="group" aria-label="Un arbre d’exemple">${unknown.join('')}${links.join('')}${cards.join('')}</svg>`;
}

function fanPicture() {
  const point = (radius, angle) => [60 + radius * Math.sin(angle), 62 - radius * Math.cos(angle)].map(value => value.toFixed(1));
  const rings = [[16, 31, 2], [32, 46, 4], [47, 60, 8]];
  const tones = ['a', 'b', 'c', 'd'];
  return `<svg viewBox="0 0 120 68" aria-hidden="true">${rings.map(([inner, outer, count]) => Array.from({ length: count }, (_, index) => {
    const from = -Math.PI / 2 + index * Math.PI / count + 0.02, to = from + Math.PI / count - 0.04;
    return `<path class="t-${count === 2 ? 'p' : tones[Math.floor(index * 4 / count)]}" d="M${point(outer, from)}A${outer} ${outer} 0 0 1 ${point(outer, to)}L${point(inner, to)}A${inner} ${inner} 0 0 0 ${point(inner, from)}Z"/>`;
  }).join('')).join('')}<circle class="t-r" cx="60" cy="62" r="14"/></svg>`;
}
const kinPicture = `<svg viewBox="0 0 120 68" aria-hidden="true"><path class="t-l" d="M60 14V24M60 24H28V38M60 24H92V38M92 50V58"/>
  <rect class="t-r" x="42" y="4" width="36" height="13" rx="4"/><rect class="t-a" x="10" y="38" width="36" height="13" rx="4"/><rect class="t-p" x="74" y="38" width="36" height="13" rx="4"/><rect class="t-d" x="74" y="55" width="36" height="13" rx="4"/></svg>`;
const linePicture = `<svg viewBox="0 0 120 68" aria-hidden="true"><path class="t-l" d="M6 34H114"/>${[[12, 'r'], [40, 'c'], [58, 'd'], [84, 'a'], [106, 'r']].map(([x, tone], index) =>
  `<circle class="t-${tone}" cx="${x}" cy="34" r="6"/><rect class="t-p" x="${x - 9}" y="${index % 2 ? 48 : 13}" width="18" height="6" rx="3"/>`).join('')}</svg>`;
const dayPicture = `<svg viewBox="0 0 120 68" aria-hidden="true"><rect class="t-p" x="34" y="6" width="52" height="56" rx="8"/><path class="t-r" d="M34 14a8 8 0 0 1 8-8h36a8 8 0 0 1 8 8v6H34Z"/><text x="60" y="49">12</text></svg>`;

export function homeMarkup(icon) {
  const feature = (href, picture, title, text) => `<a class="home-feature" href="${href}">${picture}<h3>${title}</h3><p>${text}</p></a>`;
  return `<section id="welcome" class="home" aria-labelledby="welcome-title" hidden>
    <div class="home-hero"><div class="home-inner">
      <div class="home-words">
        <div class="brand home-brand"><div class="brand-icon">${icon('sprout')}</div><span>Rameau<span class="brand-dot">.</span></span></div>
        <h1 id="welcome-title">D’où viens-tu&nbsp;?</h1>
        <p class="home-lead">Remonte les générations, relie les cousins, garde les photos et les histoires. Toute ta famille, sur un seul arbre.</p>
        <p id="welcome-notice" class="home-notice" role="status" hidden></p>
        <div class="home-actions">
          <button id="welcome-continue" type="button" class="home-main" hidden>${icon('arrow-right')} <span></span></button>
          <button id="welcome-new" type="button" class="home-main">${icon('sprout')} Créer mon arbre</button>
          <a id="welcome-sign-in" class="home-second" href="/api/auth/login">${icon('log-in')} Se connecter</a>
        </div>
        <p class="home-more"><button id="welcome-import" type="button">${icon('file-up')} Importer un fichier GEDCOM</button>
          <button id="welcome-guest" type="button">${icon('eye')} Visiter l’arbre d’exemple</button></p>
      </div>
      ${heroTree()}
    </div></div>
    <div class="home-below">
      <h2>Fais parler ton arbre</h2>
      <div class="home-features">
        ${feature('/arbre/exemple/ancetres/I8?forme=eventail', fanPicture(), 'L’éventail', 'Tous tes ancêtres d’un seul coup d’œil, à imprimer en grand.')}
        ${feature('/arbre/exemple/outils/parente?qui=I1&pour=I8', kinPicture, 'Qui est qui ?', 'Choisis deux personnes, Rameau trouve leur lien de parenté.')}
        ${feature('/arbre/exemple/personne/I1/frise', linePicture, 'Une vie en frise', 'Naissance, mariage, enfants : chaque vie se lit dans l’ordre.')}
        ${feature('/arbre/exemple/outils/dates', dayPicture, 'Les dates à fêter', 'Les anniversaires et les noces de l’année à venir.')}
      </div>
      <h2>Tes arbres t’appartiennent</h2>
      <div class="home-compare">
        <div><h3>${icon('hard-drive')} Sans compte</h3>
          <p>Tout reste dans ce navigateur, rien n’est envoyé. Pense à exporter ton arbre : si tu vides les données du navigateur, il est perdu.</p></div>
        <div><h3>${icon('cloud')} Avec un compte</h3>
          <p>Tes arbres te suivent sur tous tes appareils, et tu les partages avec tes proches. Un email et un mot de passe suffisent, ou une passkey (Touch ID, Face ID).</p></div>
        <div><h3>${icon('file-up')} Dans les deux cas</h3>
          <p>Tu importes et tu exportes tes fichiers GEDCOM, le format que lisent tous les logiciels de généalogie.</p></div>
      </div>
    </div>
  </section>`;
}
