import { ageText, readDate, sortDay } from './dates.js';
import { formatGedcomDate } from './gedcom.js';
import { regionAt } from './regions.js';

// Landmarks of French history, and of Savoy before 1860, to place a life in its time: what changed daily life,
// and what explains the records genealogists read.

// The last column says where an event is shown: by default in France, which includes Savoy while it was French.
const events = [
  ['AUG 1539', 'Ordonnance de Villers-Cotterêts', 'les curés doivent tenir des registres de baptêmes, en français pour les actes officiels'],
  ['APR 1598', 'Édit de Nantes', 'fin des guerres de Religion'],
  ['14 MAY 1643', 'Louis XIV devient roi'],
  ['APR 1667', 'Registres paroissiaux en double exemplaire'],
  ['OCT 1685', 'Révocation de l’édit de Nantes', 'exil de nombreux protestants'],
  ['JAN 1709', 'Grand Hiver', 'froid extrême et famine'],
  ['1 SEP 1715', 'Mort de Louis XIV'],
  ['10 MAY 1774', 'Louis XVI devient roi'],
  ['14 JUL 1789', 'Prise de la Bastille', 'début de la Révolution', 'both'],
  ['20 SEP 1792', 'Création de l’état civil', 'les mairies remplacent les paroisses'],
  ['21 JAN 1793', 'Exécution de Louis XVI'],
  ['5 SEP 1798', 'Service militaire obligatoire', 'loi Jourdan sur la conscription'],
  ['2 DEC 1804', 'Sacre de Napoléon'],
  ['18 JUN 1815', 'Bataille de Waterloo', 'fin de l’Empire', 'both'],
  ['1816', 'Année sans été', 'mauvaises récoltes dans toute l’Europe', 'both'],
  ['JUL 1830', 'Révolution de Juillet', 'les Trois Glorieuses'],
  ['1832', 'Épidémie de choléra'],
  ['24 FEB 1848', 'Deuxième République', 'suffrage universel masculin, abolition de l’esclavage'],
  ['2 DEC 1852', 'Napoléon III empereur'],
  ['24 MAR 1860', 'La Savoie et Nice cédées à la France', 'traité de Turin'],
  ['19 JUL 1870', 'Guerre franco-prussienne'],
  ['4 SEP 1870', 'Troisième République'],
  ['28 MAR 1882', 'École obligatoire', 'lois Jules Ferry'],
  ['MAY 1889', 'Exposition universelle', 'la tour Eiffel est inaugurée'],
  ['9 DEC 1905', 'Séparation des Églises et de l’État'],
  ['AUG 1914', 'Première Guerre mondiale', 'mobilisation générale'],
  ['11 NOV 1918', 'Armistice', 'fin de la Grande Guerre, en pleine grippe espagnole'],
  ['JUN 1936', 'Congés payés', 'Front populaire'],
  ['3 SEP 1939', 'Seconde Guerre mondiale'],
  ['22 JUN 1940', 'Armistice avec l’Allemagne', 'début de l’Occupation'],
  ['21 APR 1944', 'Droit de vote des femmes'],
  ['6 JUN 1944', 'Débarquement en Normandie'],
  ['8 MAY 1945', 'Fin de la guerre en Europe'],
  ['OCT 1945', 'Création de la Sécurité sociale'],
  ['1 NOV 1954', 'Début de la guerre d’Algérie'],
  ['4 OCT 1958', 'Cinquième République'],
  ['MAR 1962', 'Accords d’Évian', 'fin de la guerre d’Algérie'],
  ['MAY 1968', 'Mai 68'],
  ['21 JUL 1969', 'Premiers pas sur la Lune'],
  ['5 JUL 1974', 'Majorité à 18 ans'],
  ['17 JAN 1975', 'Loi Veil'],
  ['9 OCT 1981', 'Abolition de la peine de mort'],
  ['9 NOV 1989', 'Chute du mur de Berlin'],
  ['1 JAN 2002', 'Passage à l’euro'],
  ['17 MAR 2020', 'Premier confinement', 'pandémie de Covid-19'],
];

const savoyEvents = [
  ['1720', 'Le duc de Savoie devient roi de Sardaigne'],
  ['1728', 'Début du cadastre sarde', 'les « mappes », où chaque parcelle a son propriétaire'],
  ['SEP 1742', 'Occupation espagnole', 'jusqu’en février 1749'],
  ['1771', 'Édit d’affranchissement', 'les droits dus aux seigneurs peuvent être rachetés'],
  ['22 SEP 1792', 'Les troupes françaises entrent en Savoie'],
  ['27 NOV 1792', 'La Savoie devient française', 'département du Mont-Blanc'],
  ['30 MAY 1814', 'Une partie de la Savoie redevient sarde'],
  ['20 NOV 1815', 'Toute la Savoie redevient sarde', 'les curés tiennent de nouveau l’état civil'],
  ['4 MAR 1848', 'Statut albertin', 'le royaume de Sardaigne a une constitution'],
  ['APR 1860', 'Plébiscite sur le rattachement à la France'],
  ['14 JUN 1860', 'La Savoie devient française', 'départements de la Savoie et de la Haute-Savoie'],
];

// Each period runs until the start of the next one.
const frenchPeriods = [
  ['1 JAN 1000', 'Ancien Régime'],
  ['14 JUL 1789', 'Révolution'],
  ['9 NOV 1799', 'Consulat et Empire'],
  ['8 JUL 1815', 'Restauration'],
  ['9 AUG 1830', 'Monarchie de Juillet'],
  ['24 FEB 1848', 'IIe République'],
  ['2 DEC 1852', 'Second Empire'],
  ['4 SEP 1870', 'IIIe République'],
  ['10 JUL 1940', 'Occupation et Libération'],
  ['27 OCT 1946', 'IVe République'],
  ['4 OCT 1958', 'Ve République'],
];
const annexed = readDate('27 NOV 1792').start;
const returned = readDate('20 NOV 1815').start;
const french = readDate('14 JUN 1860').start;
const dated = list => list.map(([date, label]) => ({ label, start: readDate(date).start }));
const france = dated(frenchPeriods);
const during = (from, to) => france.map((period, index) => ({ label: period.label, start: Math.max(period.start, from), end: france[index + 1]?.start ?? Infinity }))
  .filter(period => period.end > from && period.start < to).map(({ label, start }) => ({ label, start }));
const periods = {
  france,
  savoy: [
    ...dated([['1 JAN 1000', 'États de Savoie'], ['1 JAN 1720', 'Royaume de Sardaigne'], ['1 SEP 1742', 'Occupation espagnole'], ['1 FEB 1749', 'Royaume de Sardaigne']]),
    ...during(annexed, returned).filter(period => period.label !== 'Restauration'),
    { label: 'Royaume de Sardaigne', start: returned },
    ...during(french, Infinity),
  ],
};

const landmarks = [...events, ...savoyEvents.map(([date, label, detail = '']) => [date, label, detail, 'savoy'])].map(([value, label, detail = '', region = 'france']) => {
  const date = readDate(value);
  const shared = region === 'both' || region === 'france' && (date.start >= french || date.start >= annexed && date.start < returned);
  return { kind: 'context', tag: '', label, detail, people: [], place: '', date, when: formatGedcomDate(value), regions: shared ? ['france', 'savoy'] : [region] };
}).sort((a, b) => a.date.start - b.date.start);

const everywhere = [{ start: -Infinity, region: 'france' }];

/** The landmarks lived through by someone, in order, with their age. regions: see regionsLived. */
export function landmarksDuring({ start, end, birth }, regions = everywhere) {
  if (start === null) return [];
  return landmarks.filter(({ date, regions: shown }) => date.start > start && date.end < end && shown.includes(regionAt(regions, date.start)))
    .map(entry => ({ ...entry, age: ageText(birth, entry.date) }));
}

/** The political periods between two days, cut to that span and following the moves between regions. */
export function periodsDuring(start, end, regions = everywhere) {
  const found = [];
  regions.forEach((stay, index) => {
    const [from, to] = [Math.max(stay.start, start), Math.min(regions[index + 1]?.start ?? Infinity, end)];
    const list = periods[stay.region];
    list.forEach((period, at) => {
      const [opens, closes] = [Math.max(period.start, from), Math.min(list[at + 1]?.start ?? Infinity, to)];
      if (closes <= opens) return;
      if (found.at(-1)?.label === period.label) found.at(-1).end = closes;
      else found.push({ label: period.label, start: opens, end: closes });
    });
  });
  return found;
}

/** Slips the landmarks between the events of a life, which keeps its own order. */
export function withLandmarks(entries, context) {
  const rows = [...entries];
  for (const landmark of context) {
    const day = sortDay(landmark.date);
    // A life opens with the birth and closes with the death, even when their dates are vague.
    let at = rows.findIndex((entry, index) => index > 0 && sortDay(entry.date) > day);
    if (at < 0) at = rows.findIndex(entry => entry.kind === 'own' && ['DEAT', 'BURI', 'CREM', 'PROB'].includes(entry.tag));
    rows.splice(at < 0 ? rows.length : at, 0, landmark);
  }
  return rows;
}
