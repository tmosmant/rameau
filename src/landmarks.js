import { t } from './i18n.js';
import { ageText, readDate, sortDay } from './dates.js';
import { formatGedcomDate } from './gedcom.js';
import { regionAt } from './regions.js';

// Landmarks of French history, and of Savoy before 1860, to place a life in its time: what changed daily life,
// and what explains the records genealogists read.

// The last column says where an event is shown: by default in France, which includes Savoy while it was French.
const events = [
  ['AUG 1539', t`Ordonnance de Villers-Cotterêts`, t`les curés doivent tenir des registres de baptêmes, en français pour les actes officiels`],
  ['APR 1598', t`Édit de Nantes`, t`fin des guerres de Religion`],
  ['14 MAY 1643', t`Louis XIV devient roi`],
  ['APR 1667', t`Registres paroissiaux en double exemplaire`],
  ['OCT 1685', t`Révocation de l’édit de Nantes`, t`exil de nombreux protestants`],
  ['JAN 1709', t`Grand Hiver`, t`froid extrême et famine`],
  ['1 SEP 1715', t`Mort de Louis XIV`],
  ['10 MAY 1774', t`Louis XVI devient roi`],
  ['14 JUL 1789', t`Prise de la Bastille`, t`début de la Révolution`, 'both'],
  ['20 SEP 1792', t`Création de l’état civil`, t`les mairies remplacent les paroisses`],
  ['21 JAN 1793', t`Exécution de Louis XVI`],
  ['5 SEP 1798', t`Service militaire obligatoire`, t`loi Jourdan sur la conscription`],
  ['2 DEC 1804', t`Sacre de Napoléon`],
  ['18 JUN 1815', t`Bataille de Waterloo`, t`fin de l’Empire`, 'both'],
  ['1816', t`Année sans été`, t`mauvaises récoltes dans toute l’Europe`, 'both'],
  ['JUL 1830', t`Révolution de Juillet`, t`les Trois Glorieuses`],
  ['1832', t`Épidémie de choléra`],
  ['24 FEB 1848', t`Deuxième République`, t`suffrage universel masculin, abolition de l’esclavage`],
  ['2 DEC 1852', t`Napoléon III empereur`],
  ['24 MAR 1860', t`La Savoie et Nice cédées à la France`, t`traité de Turin`],
  ['19 JUL 1870', t`Guerre franco-prussienne`],
  ['4 SEP 1870', t`Troisième République`],
  ['28 MAR 1882', t`École obligatoire`, 'lois Jules Ferry'],
  ['MAY 1889', t`Exposition universelle`, t`la tour Eiffel est inaugurée`],
  ['9 DEC 1905', t`Séparation des Églises et de l’État`],
  ['AUG 1914', t`Première Guerre mondiale`, t`mobilisation générale`],
  ['11 NOV 1918', t`Armistice`, t`fin de la Grande Guerre, en pleine grippe espagnole`],
  ['JUN 1936', t`Congés payés`, t`Front populaire`],
  ['3 SEP 1939', t`Seconde Guerre mondiale`],
  ['22 JUN 1940', t`Armistice avec l’Allemagne`, t`début de l’Occupation`],
  ['21 APR 1944', t`Droit de vote des femmes`],
  ['6 JUN 1944', t`Débarquement en Normandie`],
  ['8 MAY 1945', t`Fin de la guerre en Europe`],
  ['OCT 1945', t`Création de la Sécurité sociale`],
  ['1 NOV 1954', t`Début de la guerre d’Algérie`],
  ['4 OCT 1958', t`Cinquième République`],
  ['MAR 1962', t`Accords d’Évian`, t`fin de la guerre d’Algérie`],
  ['MAY 1968', t`Mai 68`],
  ['21 JUL 1969', t`Premiers pas sur la Lune`],
  ['5 JUL 1974', t`Majorité à 18 ans`],
  ['17 JAN 1975', t`Loi Veil`],
  ['9 OCT 1981', t`Abolition de la peine de mort`],
  ['9 NOV 1989', t`Chute du mur de Berlin`],
  ['1 JAN 2002', t`Passage à l’euro`],
  ['17 MAR 2020', t`Premier confinement`, t`pandémie de Covid-19`],
];

const savoyEvents = [
  ['1720', t`Le duc de Savoie devient roi de Sardaigne`],
  ['1728', t`Début du cadastre sarde`, t`les « mappes », où chaque parcelle a son propriétaire`],
  ['SEP 1742', t`Occupation espagnole`, t`jusqu’en février 1749`],
  ['1771', t`Édit d’affranchissement`, t`les droits dus aux seigneurs peuvent être rachetés`],
  ['22 SEP 1792', t`Les troupes françaises entrent en Savoie`],
  ['27 NOV 1792', t`La Savoie devient française`, t`département du Mont-Blanc`],
  ['30 MAY 1814', t`Une partie de la Savoie redevient sarde`],
  ['20 NOV 1815', t`Toute la Savoie redevient sarde`, t`les curés tiennent de nouveau l’état civil`],
  ['4 MAR 1848', t`Statut albertin`, t`le royaume de Sardaigne a une constitution`],
  ['APR 1860', t`Plébiscite sur le rattachement à la France`],
  ['14 JUN 1860', t`La Savoie devient française`, t`départements de la Savoie et de la Haute-Savoie`],
];

// Each period runs until the start of the next one.
const frenchPeriods = [
  ['1 JAN 1000', t`Ancien Régime`],
  ['14 JUL 1789', t`Révolution`],
  ['9 NOV 1799', t`Consulat et Empire`],
  ['8 JUL 1815', t`Restauration`],
  ['9 AUG 1830', t`Monarchie de Juillet`],
  ['24 FEB 1848', t`IIe République`],
  ['2 DEC 1852', t`Second Empire`],
  ['4 SEP 1870', t`IIIe République`],
  ['10 JUL 1940', t`Occupation et Libération`],
  ['27 OCT 1946', t`IVe République`],
  ['4 OCT 1958', t`Ve République`],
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
    ...dated([['1 JAN 1000', t`États de Savoie`], ['1 JAN 1720', t`Royaume de Sardaigne`], ['1 SEP 1742', t`Occupation espagnole`], ['1 FEB 1749', t`Royaume de Sardaigne`]]),
    ...during(annexed, returned).filter(period => period.label !== 'Restauration'),
    { label: t`Royaume de Sardaigne`, start: returned },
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
