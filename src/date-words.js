import { language } from './i18n.js';

// The words of dates, as shown and as typed in the editor.

const words = {
  fr: {
    months: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
    short: ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
    terms: { ABT: 'vers', BEF: 'avant', AFT: 'après', BET: 'entre', AND: 'et', FROM: 'de', TO: 'à', EST: 'estimé', CAL: 'calculé', BCE: 'av. J.-C.' },
    since: 'depuis', until: 'jusqu’à',
    republican: ['vendémiaire', 'brumaire', 'frimaire', 'nivôse', 'pluviôse', 'ventôse', 'germinal', 'floréal', 'prairial', 'messidor', 'thermidor', 'fructidor', 'jour complémentaire'],
    hebrew: ['tichri', 'hechvan', 'kislev', 'tevet', 'chevat', 'adar', 'adar II', 'nissan', 'iyar', 'sivan', 'tamouz', 'av', 'eloul'],
  },
  en: {
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'],
    terms: { ABT: 'about', BEF: 'before', AFT: 'after', BET: 'between', AND: 'and', FROM: 'from', TO: 'to', EST: 'estimated', CAL: 'calculated', BCE: 'BC' },
    since: 'from', until: 'until',
    republican: ['Vendémiaire', 'Brumaire', 'Frimaire', 'Nivôse', 'Pluviôse', 'Ventôse', 'Germinal', 'Floréal', 'Prairial', 'Messidor', 'Thermidor', 'Fructidor', 'complementary day'],
    hebrew: ['Tishrei', 'Cheshvan', 'Kislev', 'Tevet', 'Shevat', 'Adar', 'Adar II', 'Nisan', 'Iyar', 'Sivan', 'Tammuz', 'Av', 'Elul'],
  },
  es: {
    months: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    short: ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'],
    terms: { ABT: 'hacia', BEF: 'antes de', AFT: 'después de', BET: 'entre', AND: 'y', FROM: 'desde', TO: 'hasta', EST: 'estimado', CAL: 'calculado', BCE: 'a. C.' },
    since: 'desde', until: 'hasta',
    republican: ['vendimiario', 'brumario', 'frimario', 'nivoso', 'pluvioso', 'ventoso', 'germinal', 'floreal', 'pradial', 'mesidor', 'termidor', 'fructidor', 'día complementario'],
    hebrew: ['tishrei', 'jeshván', 'kislev', 'tevet', 'shevat', 'adar', 'adar II', 'nisán', 'iyar', 'siván', 'tamuz', 'av', 'elul'],
  },
};
export const dateWords = words[language];

const spanishDate = new RegExp(`(?:\\b(\\d{1,2}) )?\\b(${words.es.months.join('|')}) (\\d{3,4})\\b`, 'g');
/** Spanish links the parts of a date: "antes del 12 de marzo de 1890". */
export const linkDate = text => language !== 'es' ? text : text
  .replace(spanishDate, (_, day, month, year) => `${day ? `${day} de ` : ''}${month} de ${year}`)
  .replace(/\b(antes|después) de (?=\d{1,2} de )/g, '$1 del ');

/** The number of a month (1 to 12) from the word someone typed, without accents, in any of the three languages. */
export const monthNumbers = {
  janvier: 1, janv: 1, jan: 1, fevrier: 2, fevr: 2, fev: 2, feb: 2, mars: 3, mar: 3, avril: 4, avr: 4, apr: 4,
  mai: 5, may: 5, juin: 6, jun: 6, juillet: 7, juil: 7, jul: 7, aout: 8, aug: 8, septembre: 9, sept: 9, sep: 9,
  octobre: 10, oct: 10, novembre: 11, nov: 11, decembre: 12, dec: 12, ene: 1, abr: 4, ago: 8, set: 9, setiembre: 9, dic: 12,
  ...Object.fromEntries([words.en, words.es].flatMap(({ months }) => months.map((month, index) => [month.toLowerCase(), index + 1]))),
};
