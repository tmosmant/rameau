import '../theme.css';
import './site.css';
import './footer.css';
import { blankChart, isLandscape } from './blank-chart.js';
import { kinDegrees, kinTerm } from './kin-terms.js';
import { longDate, republicanMonths } from './widgets.js';
import { watchErrors } from '../error-report.js';
import { leaveFile } from '../handoff.js';
import { saveLanguage } from '../language.js';
import { lastRepublicanDay, republicanDay, roman, toRepublican } from '../republican.js';

watchErrors();

// These pages keep nothing: nothing to hand over from the old address.
if (location.hostname === 'rameau.mosmant.fr') location.replace(`https://rameau.org${location.pathname}`);

const language = document.documentElement.lang;
const texts = {
  fr: {
    is(term, sex, up, down) {
      const [un, le, ton] = sex === 'F' ? ['une', 'la', 'ta'] : ['un', 'le', 'ton'];
      const vowel = /^[aeiouy]/.test(term);
      // "un cousin germain de ton père", "le fils d’un cousin germain", but "ton cousin germain".
      const article = up < 2 || down < 2 || up === down ? vowel ? 'ton' : ton : up > down ? un : vowel ? 'l’' : le;
      return `C’est ${article}${article === 'l’' ? '' : ' '}<strong>${term}</strong>.`;
    },
    same: 'C’est la même personne.',
    degrees: (civil, canon) => `${civil}${civil === 1 ? 'er' : 'e'} degré en droit civil, ${canon}${canon === 1 ? 'er' : 'e'} degré en droit canonique.`,
    noExtra: 'Il n’y a que 5 jours complémentaires, 6 en l’an III, VII et XI.', noDate: 'Cette date n’existe pas.', ended: 'Le calendrier républicain s’arrête au 10 nivôse an XIV (31 décembre 1805).', before: 'Le calendrier républicain commence le 22 septembre 1792.',
    republican: (day, month, year) => `${day}${day === '1' ? 'er' : ''} ${month.toLowerCase()} an ${year}`, extra: (day, year) => `${day}${day === 1 ? 'er' : 'e'} jour complémentaire an ${year}`,
    opening: 'Ouverture…', failed: 'Ce navigateur ne laisse pas passer le fichier. Ouvre Rameau, puis choisis « Importer un arbre ».', wrong: 'Choisis un fichier .ged, .gdz ou .zip.',
  },
  en: {
    is: term => `This is your <strong>${term}</strong>.`, same: 'This is the same person.',
    degrees: (civil, canon) => `Degree of kinship: ${civil} in civil law, ${canon} in canon law.`,
    noExtra: 'There are only 5 complementary days, 6 in Years III, VII and XI.', noDate: 'This date does not exist.', ended: 'The Republican calendar ended on 10 Nivôse Year XIV (31 December 1805).', before: 'The Republican calendar began on 22 September 1792.',
    republican: (day, month, year) => `${day} ${month} Year ${year}`, extra: (day, year) => `Complementary day ${day}, Year ${year}`,
    opening: 'Opening…', failed: 'This browser will not pass the file on. Open Rameau, then choose “Import a tree”.', wrong: 'Choose a .ged, .gdz or .zip file.',
  },
  es: {
    is: term => `Es tu <strong>${term}</strong>.`, same: 'Es la misma persona.',
    degrees: (civil, canon) => `Grado de parentesco: ${civil}.º en derecho civil, ${canon}.º en derecho canónico.`,
    noExtra: 'Solo hay 5 días complementarios, 6 en los años III, VII y XI.', noDate: 'Esta fecha no existe.', ended: 'El calendario republicano terminó el 10 de nivôse del año XIV (31 de diciembre de 1805).', before: 'El calendario republicano empezó el 22 de septiembre de 1792.',
    republican: (day, month, year) => `${day} de ${month.toLowerCase()} del año ${year}`, extra: (day, year) => `${day}.º día complementario del año ${year}`,
    opening: 'Abriendo…', failed: 'Este navegador no deja pasar el archivo. Abre Rameau y elige «Importar un árbol».', wrong: 'Elige un archivo .ged, .gdz o .zip.',
  },
}[language];

// The application opens in the language of the page that leads to it, or in the one just chosen at the bottom.
for (const type of ['click', 'auxclick']) document.addEventListener(type, event => {
  const link = event.target.closest('a');
  if (link?.hreflang) saveLanguage(link.hreflang);
  else if (/^\/(?:arbre\/|\?)/.test(link?.getAttribute('href') ?? '')) saveLanguage(language);
});

const weekday = days => longDate(days, language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const tools = {
  kinship({ up, down, sex }) {
    if (!up && !down) return texts.same;
    const term = kinTerm(language, up, down, sex);
    const { civil, canon } = kinDegrees(up, down);
    return `<p>${texts.is(term, sex, up, down)}</p><small>${texts.degrees(civil, canon)}</small>`;
  },
  'from-republican'({ day, month, year }) {
    const days = republicanDay(year, month, day);
    if (days === null) return texts.noExtra;
    return days > lastRepublicanDay ? texts.ended : `<p><strong>${weekday(days)}</strong></p>`;
  },
  'to-republican'({ day, month, year }) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCDate() !== day) return texts.noDate;
    const found = toRepublican(date.getTime() / 864e5);
    if (!found) return texts.before;
    return `<p><strong>${found.month === 12 ? texts.extra(found.day, roman(found.year)) : texts.republican(String(found.day), republicanMonths[found.month], roman(found.year))}</strong></p>`;
  },
};

const read = form => Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, /^\d+$/.test(value) ? Number(value) : value]));

for (const [name, answer] of Object.entries(tools)) {
  const form = document.querySelector(`[data-tool="${name}"]`);
  if (!form) continue;
  const show = () => { form.querySelector('output').innerHTML = answer(read(form)); };
  form.addEventListener('input', show);
  form.addEventListener('submit', event => event.preventDefault());
  show();
}

const printer = document.querySelector('[data-tool="print"]');
if (printer) {
  const page = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, page];
  const show = () => {
    const { kind, generations, paper } = read(printer);
    printer.querySelector('.chart-sheet').innerHTML = blankChart(kind, generations, language);
    page.replaceSync(`@page { size: ${paper} ${isLandscape(kind, generations) ? 'landscape' : 'portrait'}; margin: 10mm; }`);
  };
  printer.addEventListener('input', show);
  printer.addEventListener('submit', event => {
    event.preventDefault();
    window.print();
  });
  show();
}

const opener = document.querySelector('[data-tool="gedcom"]');
if (opener) {
  const say = text => { opener.querySelector('output').textContent = text; };
  const open = async file => {
    if (!file) return;
    if (!/\.(?:ged|gedcom|gdz|zip)$/i.test(file.name)) return say(texts.wrong);
    say(texts.opening);
    try {
      await leaveFile(file);
      saveLanguage(language);
      location.assign('/?ouvrir');
    } catch { say(texts.failed); }
  };
  const input = opener.querySelector('input');
  input.addEventListener('change', () => {
    open(input.files[0]);
    input.value = '';
  });
  // Dropped beside the box, the file would replace the page.
  document.addEventListener('dragover', event => event.preventDefault());
  document.addEventListener('drop', event => {
    event.preventDefault();
    open(event.dataTransfer.files[0]);
  });
}
