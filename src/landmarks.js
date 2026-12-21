import { ageText, readDate, sortDay } from './dates.js';
import { formatGedcomDate } from './gedcom.js';

// Landmarks of French history to place a life in its time: what changed daily life,
// and what explains the records genealogists read.

const events = [
  ['AUG 1539', 'Ordonnance de Villers-Cotterêts', 'les curés doivent tenir des registres de baptêmes, en français pour les actes officiels'],
  ['APR 1598', 'Édit de Nantes', 'fin des guerres de Religion'],
  ['14 MAY 1643', 'Louis XIV devient roi'],
  ['APR 1667', 'Registres paroissiaux en double exemplaire'],
  ['OCT 1685', 'Révocation de l’édit de Nantes', 'exil de nombreux protestants'],
  ['JAN 1709', 'Grand Hiver', 'froid extrême et famine'],
  ['1 SEP 1715', 'Mort de Louis XIV'],
  ['10 MAY 1774', 'Louis XVI devient roi'],
  ['14 JUL 1789', 'Prise de la Bastille', 'début de la Révolution'],
  ['20 SEP 1792', 'Création de l’état civil', 'les mairies remplacent les paroisses'],
  ['21 JAN 1793', 'Exécution de Louis XVI'],
  ['5 SEP 1798', 'Service militaire obligatoire', 'loi Jourdan sur la conscription'],
  ['2 DEC 1804', 'Sacre de Napoléon'],
  ['18 JUN 1815', 'Bataille de Waterloo', 'fin de l’Empire'],
  ['1816', 'Année sans été', 'mauvaises récoltes dans toute l’Europe'],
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

// Each period runs until the start of the next one.
const periods = [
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
].map(([date, label], index) => ({ label, index, start: readDate(date).start }));

const landmarks = events.map(([value, label, detail = '']) => {
  const date = readDate(value);
  return { kind: 'context', tag: '', label, detail, people: [], place: '', date, when: formatGedcomDate(value) };
});

/** The landmarks lived through by someone, in order, with their age. */
export function landmarksDuring({ start, end, birth }) {
  if (start === null) return [];
  return landmarks.filter(({ date }) => date.start > start && date.end < end)
    .map(entry => ({ ...entry, age: ageText(birth, entry.date) }));
}

/** The political periods between two days, cut to that span. */
export function periodsDuring(start, end) {
  return periods.map((period, index) => ({
    ...period, start: Math.max(period.start, start), end: Math.min(periods[index + 1]?.start ?? Infinity, end),
  })).filter(period => period.end > period.start);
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
