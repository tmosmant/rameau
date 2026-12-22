import { blankChart, chartGenerations } from './blank-chart.js';
import { kinTerm } from './kin-terms.js';
import { republicanDay, roman } from '../republican.js';

// The tools of the pages, as written into the HTML at build time. src/pages/site.js brings them to life.

const locales = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' };
export const republicanMonths = ['Vendémiaire', 'Brumaire', 'Frimaire', 'Nivôse', 'Pluviôse', 'Ventôse', 'Germinal', 'Floréal', 'Prairial', 'Messidor', 'Thermidor', 'Fructidor'];
export const longDate = (days, language, options = { day: 'numeric', month: 'long', year: 'numeric' }) => {
  const text = new Intl.DateTimeFormat(locales[language], { ...options, timeZone: 'UTC' }).format(new Date(days * 864e5));
  return language === 'fr' ? text.replace(/(^|\s)1 /, '$11er ') : text;
};
const monthNames = language => Array.from({ length: 12 }, (_, month) => longDate(Date.UTC(2001, month, 1) / 864e5, language, { month: 'long' }));

const option = (value, text, selected) => `<option value="${value}"${selected ? ' selected' : ''}>${text}</option>`;
const select = (name, label, options) => `<label>${label}<select name="${name}">${options}</select></label>`;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

const kin = {
  fr: { you: 'Pour toi, l’ancêtre commun est…', them: 'Pour l’autre personne, c’est…', who: 'L’autre personne est', man: 'un homme', woman: 'une femme', self: ['toi', 'l’autre personne'],
    corner: 'L’ancêtre commun est…', yours: 'pour toi' },
  en: { you: 'To you, the common ancestor is…', them: 'To the other person, it is…', who: 'The other person is', man: 'a man', woman: 'a woman', self: ['you', 'the other person'],
    corner: 'The common ancestor is…', yours: 'to you' },
  es: { you: 'Para ti, el antepasado común es…', them: 'Para la otra persona, es…', who: 'La otra persona es', man: 'un hombre', woman: 'una mujer', self: ['tú', 'la otra persona'],
    corner: 'El antepasado común es…', yours: 'para ti' },
};
const lineNames = {
  fr: ['le père ou la mère', 'un grand-parent', 'un arrière-grand-parent', 'un arrière-arrière-grand-parent', 'un ancêtre à la 5e génération', 'un ancêtre à la 6e génération'],
  en: ['a parent', 'a grandparent', 'a great-grandparent', 'a great-great-grandparent', 'an ancestor 5 generations up', 'an ancestor 6 generations up'],
  es: ['el padre o la madre', 'un abuelo o abuela', 'un bisabuelo o bisabuela', 'un tatarabuelo o tatarabuela', 'un antepasado de 5.ª generación', 'un antepasado de 6.ª generación'],
};

export function kinshipTool(language) {
  const words = kin[language];
  const lines = side => [option(0, words.self[side]), ...lineNames[language].map((name, index) => option(index + 1, name, index === 1))].join('');
  return `<form class="tool" data-tool="kinship">
    <div class="tool-fields">${select('up', words.you, lines(0))}${select('down', words.them, lines(1))}${select('sex', words.who, option('M', words.man) + option('F', words.woman))}</div>
    <output class="tool-result" aria-live="polite"></output></form>`;
}

export function kinshipTable(language) {
  const words = kin[language], names = lineNames[language].slice(0, 4);
  return `<div class="table-scroll"><table class="kin-table"><thead><tr><th scope="col">${words.corner}</th>${names.map(name => `<th scope="col">${name} ${words.yours}</th>`).join('')}</tr></thead>
    <tbody>${names.map((name, down) => `<tr><th scope="row">${name}<br><small>${words.them.replace(/,.*$/, '').toLowerCase()}</small></th>${names.map((_, up) => `<td>${kinTerm(language, up + 1, down + 1, 'M')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const calendar = {
  fr: { from: 'Du calendrier républicain', to: 'Vers le calendrier républicain', day: 'Jour', month: 'Mois', year: 'Année', extra: 'Jours complémentaires', an: 'an', first: '1er vendémiaire', begins: 'commence le', months: 'Mois', years: 'Année', until: 'Dates de l’an II' },
  en: { from: 'From the Republican calendar', to: 'To the Republican calendar', day: 'Day', month: 'Month', year: 'Year', extra: 'Complementary days', an: 'Year', first: '1 Vendémiaire', begins: 'begins on', months: 'Month', years: 'Year', until: 'Dates in Year II' },
  es: { from: 'Del calendario republicano', to: 'Al calendario republicano', day: 'Día', month: 'Mes', year: 'Año', extra: 'Días complementarios', an: 'año', first: '1 de vendémiaire', begins: 'empieza el', months: 'Mes', years: 'Año', until: 'Fechas del año II' },
};

export function republicanTool(language) {
  const words = calendar[language];
  return `<div class="tool tool-pair">
    <form data-tool="from-republican"><h2>${words.from}</h2><div class="tool-fields">
      ${select('day', words.day, range(1, 30).map(day => option(day, day, day === 12)).join(''))}
      ${select('month', words.month, [...republicanMonths, words.extra].map((name, index) => option(index, name, index === 6)).join(''))}
      ${select('year', words.year, range(1, 14).map(year => option(year, `${words.an} ${roman(year)}`, year === 6)).join(''))}</div>
      <output class="tool-result" aria-live="polite"></output></form>
    <form data-tool="to-republican"><h2>${words.to}</h2><div class="tool-fields">
      ${select('day', words.day, range(1, 31).map(day => option(day, day)).join(''))}
      ${select('month', words.month, monthNames(language).map((name, index) => option(index + 1, name, index === 3)).join(''))}
      ${select('year', words.year, range(1792, 1805).map(year => option(year, year, year === 1798)).join(''))}</div>
      <output class="tool-result" aria-live="polite"></output></form></div>`;
}

export function republicanTables(language) {
  const words = calendar[language];
  const months = [...republicanMonths, words.extra].map((name, month) => {
    const [start, end] = [republicanDay(2, month, 1), month < 12 ? republicanDay(2, month, 30) : republicanDay(2, 12, 5)];
    return `<tr><th scope="row">${name}</th><td>${longDate(start, language)} – ${longDate(end, language)}</td></tr>`;
  }).join('');
  const years = range(1, 14).map(year => `<tr><th scope="row">${words.an} ${roman(year)}</th><td>${words.begins} ${longDate(republicanDay(year, 0, 1), language)}</td></tr>`).join('');
  return `<div class="table-pair"><table><thead><tr><th scope="col">${words.months}</th><th scope="col">${words.until}</th></tr></thead><tbody>${months}</tbody></table>
    <table><thead><tr><th scope="col">${words.years}</th><th scope="col">${words.first}</th></tr></thead><tbody>${years}</tbody></table></div>`;
}

const print = {
  fr: { shape: 'Forme', fan: 'Éventail', tree: 'Arbre', generations: 'Générations', paper: 'Papier', button: 'Imprimer' },
  en: { shape: 'Shape', fan: 'Fan chart', tree: 'Tree', generations: 'Generations', paper: 'Paper', button: 'Print' },
  es: { shape: 'Forma', fan: 'Abanico', tree: 'Árbol', generations: 'Generaciones', paper: 'Papel', button: 'Imprimir' },
};
export function printTool(language) {
  const words = print[language];
  return `<form class="tool" data-tool="print"><div class="tool-fields">
    ${select('kind', words.shape, option('fan', words.fan) + option('tree', words.tree))}
    ${select('generations', words.generations, chartGenerations.map(count => option(count, count, count === 5)).join(''))}
    ${select('paper', words.paper, option('A4', 'A4') + option('A3', 'A3'))}
    <button class="home-main" type="submit">${words.button}</button></div>
    <div class="chart-sheet">${blankChart('fan', 5, language)}</div></form>`;
}

const open = {
  fr: ['Choisir un fichier .ged', 'ou dépose-le ici'], en: ['Choose a .ged file', 'or drop it here'], es: ['Elegir un archivo .ged', 'o suéltalo aquí'],
};
export function gedcomTool(language) {
  const [choose, drop] = open[language];
  return `<form class="tool file-tool" data-tool="gedcom"><label class="home-main">${choose}<input type="file" accept=".ged,.gedcom,.gdz,.zip"></label><span>${drop}</span>
    <output class="tool-result" aria-live="polite"></output></form>`;
}
