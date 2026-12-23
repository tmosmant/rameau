import { language, t } from './i18n.js';
import { lifeEvent } from './online-search.js';

// Looks for a person in the old newspapers scanned by the BnF, through the open API of Gallica, asked by the browser itself.
// https://api.bnf.fr/fr/api-gallica-de-recherche : 10 searches a minute for each visitor. Nothing is sent before a click.

const searchAddress = 'https://openapi.bnf.fr/recherche/sru/gallica/1.0.0/sru';
const textAddress = 'https://openapi.bnf.fr/occurence/texte/gallica/1.0.0/ContentSearch';
const longLife = 90;
/** The first newspaper, and the years after which almost none is free to read. */
const press = { from: 1631, to: 1955 };
const shown = 8;
/** How far the town may be from the name, in words. */
const near = 30;

// A quote would end the string of the query.
const word = text => text.replace(/["\\()\s]+/g, ' ').trim();

/** What is looked for: { names, town, from, to }, or null when the profile does not say enough. */
export function pressSearch(project, person) {
  const [given, surname] = [word(person.given).split(' ')[0], word(person.surname)];
  const born = lifeEvent(project, person, ['BIRT', 'CHR', 'BAPM']);
  const died = lifeEvent(project, person, ['DEAT', 'BURI', 'CREM']);
  if (!given || !surname || !born.period && !died.period) return null;
  const from = Math.max(born.period?.from ?? died.period.from - longLife, press.from);
  const to = Math.min(died.period?.to ?? born.period.to + longLife, press.to);
  if (from > to) return null;
  return { names: [`${given} ${surname}`, `${surname} ${given}`], town: word((born.place || died.place).split(', ')[0]), from, to };
}

export function pressQuery({ names, town, from, to }) {
  const found = names.map(name => town ? `(text adj "${name}" prox/unit=word/distance=${near} text adj "${town}")` : `text adj "${name}"`).join(' or ');
  return `(${found}) and dc.type any "fascicule" and dc.date >= "${from}" and dc.date <= "${to}"`;
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = text => text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
  return code ? code <= 0x10ffff ? String.fromCodePoint(code) : '' : entities[name] ?? all;
});
const field = (xml, name) => decode(xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1] ?? '').trim();

/** The answer to a search: { total, papers: [{ ark, title, date }] }. */
export function readPapers(xml) {
  const total = field(xml, 'srw:numberOfRecords');
  if (!total) throw new Error('unreadable answer');
  const papers = xml.split('<srw:record>').slice(1).map(record => ({ ark: field(record, 'uri'), title: field(record, 'dc:title'), date: field(record, 'dc:date') }))
    .filter(({ ark, title }) => /^[a-z0-9]+$/.test(ark) && title);
  return { total: Number(total), papers };
}

/** The first page that has the name: { page, parts: [{ text, found }] }, or null. */
export function readExcerpt(xml) {
  const item = xml.split('<item>')[1];
  if (!item) return null;
  // The text is HTML written inside XML; the site puts "(...)" between two passages.
  const [passage] = field(item, 'content').split('(...)').filter(text => text.includes('highlight'));
  if (!passage) return null;
  const parts = passage.split(/(<span class='highlight'>.*?<\/span>)/).map(part => ({
    text: decode(part.replace(/<[^>]*>/g, '')), found: part.startsWith('<span'),
  })).filter(part => part.text);
  return { page: Number(field(item, 'p_id').match(/\d+/)?.[0]) || 1, parts };
}

export function paperDate(date) {
  const [, year, month, day] = date.match(/^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/) ?? [];
  if (!month) return date;
  return new Date(Date.UTC(year, month - 1, day ?? 1)).toLocaleDateString(language, { timeZone: 'UTC', year: 'numeric', month: 'long', ...day && { day: 'numeric' } });
}

export const paperUrl = ({ ark, page }, name) => `https://gallica.bnf.fr/ark:/12148/${ark}/f${page ?? 1}.item.r=${encodeURIComponent(name)}`;

async function ask(address, params, signal = AbortSignal.timeout(25_000)) {
  let response;
  try {
    response = await fetch(`${address}?${new URLSearchParams(params)}`, { signal });
  } catch {
    throw new Error(t`Gallica ne répond pas pour l’instant. Réessaie plus tard.`);
  }
  if (response.status === 429) throw new Error(t`Gallica limite le nombre de recherches. Attends une minute, puis réessaie.`);
  if (!response.ok) throw new Error(t`Gallica ne répond pas pour l’instant. Réessaie plus tard.`);
  return response.text();
}

/** { total, papers: [{ ark, title, date, page, parts }] }; a paper without a passage to show is kept, without its text. */
export async function searchPress(search) {
  const answer = await ask(searchAddress, { query: pressQuery(search), maximumRecords: shown, collapsing: 'false' });
  let found;
  try { found = readPapers(answer); } catch { throw new Error(t`Gallica ne répond pas pour l’instant. Réessaie plus tard.`); }
  const query = search.names.map(name => `text adj "${name}"`).join(' or ');
  const papers = await Promise.all(found.papers.map(async paper => {
    try {
      return { ...paper, ...readExcerpt(await ask(textAddress, { ark: `ark:/12148/${paper.ark}`, query })) };
    } catch { return paper; }
  }));
  return { ...found, papers };
}
