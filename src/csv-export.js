// The list of people as a spreadsheet: one line each, in the order of the file.

import { t } from './i18n.js';

const columns = [
  [t`Prénoms`, person => person.given],
  [t`Nom|famille`, person => person.surname],
  [t`Année de naissance`, person => person.birth],
  [t`Lieu de naissance`, person => person.place],
];

function cell(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  // A spreadsheet would run a text starting like this as a formula.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[";]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Semicolons and a byte order mark: what Excel in French needs to split the columns and read the accents. */
export function exportCsv(project) {
  const lines = [columns.map(([title]) => title), ...[...project.people.values()].map(person => columns.map(([, read]) => read(person)))];
  return '\uFEFF' + lines.map(line => line.map(cell).join(';') + '\r\n').join('');
}
