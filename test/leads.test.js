import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { findLeads, isAbroad } from '../src/leads.js';

// Every name here is made up.
const person = (id, name, sex, lines, family = '') => [`0 @${id}@ INDI`, `1 NAME ${name}`, `1 SEX ${sex}`, ...lines, family && `1 FAMC @${family}@`].filter(Boolean).join('\n');
const event = (tag, date, place) => [`1 ${tag}`, date && `2 DATE ${date}`, place && `2 PLAC ${place}`].filter(Boolean);
const family = (id, father, mother, child) => [`0 @${id}@ FAM`, father && `1 HUSB @${father}@`, mother && `1 WIFE @${mother}@`, `1 CHIL @${child}@`].filter(Boolean).join('\n');
const project = parseGedcom(['0 HEAD',
  person('ME', 'Zoé /Rivet/', 'F', event('BIRT', '1 JAN 1990', 'Lyon'), 'F1'),
  person('DAD', 'Paul /Rivet/', 'M', [...event('BIRT', '4 NOV 1935', 'Lyon, Rhône'), ...event('DEAT')], 'F2'),
  person('MUM', 'Anne /Collomb/', 'F', event('BIRT', '1960')),
  person('GP', 'Jean /Rivet/', 'M', [...event('BIRT', '1899', 'Modane, Savoie, France'), ...event('DEAT', '1 FEB 1980', 'Modane')], 'F3'),
  person('GM', 'Rose /Rossi/', 'F', [...event('BIRT', '1901', 'Turin, Italie'), ...event('DEAT', '5 MAY 1975', 'Modane')]),
  person('GGP', 'Luc /Rivet/', 'M', event('DEAT', '3 MAR 1925')),
  person('GGM', 'Léa /Secret/', 'F', ['1 RESN confidential', ...event('DEAT', '1930')]),
  family('F1', 'DAD', 'MUM', 'ME'), family('F2', 'GP', 'GM', 'DAD'), family('F3', 'GGP', 'GGM', 'GP'), '0 TRLR'].join('\n'));
const leads = findLeads(project, '@ME@', 2026);
const of = id => leads.find(lead => lead.id === `@${id}@`);

test('the ancestors with something missing, closest first; the living and the confidential are left out', () => {
  assert.deepEqual(leads.map(({ id }) => id), ['@DAD@', '@GP@', '@GM@', '@GGP@']);
  assert.deepEqual(leads.map(({ missing }) => missing), [['death'], ['birthDay'], ['birthDay', 'parents'], ['birth', 'birthPlace', 'parents']]);
});

test('each one is sent where the act is most likely to be', () => {
  assert.equal(of('DAD').hint.kind, 'deaths');
  assert.deepEqual([of('GP').hint.kind, of('GP').hint.department, of('GP').hint.act, of('GP').hint.year], ['archives', '73', 'birth', 1899]);
  assert.equal(of('GM').hint.kind, 'abroad');
  // Nothing but a death: the birth is guessed from the child.
  assert.deepEqual([of('GGP').hint.kind, of('GGP').hint.year, of('GGP').hint.guessed], ['census', 1869, true]);
});

test('another country is told from a French place', () => {
  assert.deepEqual(['Turin, Italie', 'Lyon, Rhône', 'Modane', 'Genève, Suisse', 'Lyon, France', ''].map(isAbroad), [true, false, false, true, false, false]);
});
