import assert from 'node:assert/strict';
import test from 'node:test';
import { associationRole, formatGedcomDate, formatPlace, gedcomFieldLabel, isClockTime, nameKey, parseGedcom } from '../src/gedcom.js';

test('GEDCOM date keywords are localized without changing literal phrases', () => {
  assert.equal(formatGedcomDate('BET 2 JAN 1872 AND 3 FEB 1873'), 'entre 2 janvier 1872 et 3 février 1873');
  assert.equal(formatGedcomDate('(ABT the event)'), '(ABT the event)');
});

test('common ceremony fields are translated and unknown extensions keep their tag', () => {
  assert.equal(gedcomFieldLabel({ tag: 'BAPM', value: '' }), 'Baptême');
  assert.equal(gedcomFieldLabel({ tag: '_WT1', value: '@639@' }), 'Témoin');
  assert.equal(gedcomFieldLabel({ tag: '_HOR', value: '08:15' }), 'Heure');
  assert.equal(gedcomFieldLabel({ tag: '_HOR', value: 'Minuit' }), 'Heure');
  assert.equal(gedcomFieldLabel({ tag: '_XYZ', value: '' }), 'Champ GEDCOM (_XYZ)');
});

test('godparents, birth measures and death circumstances get readable labels', () => {
  assert.equal(gedcomFieldLabel({ tag: '_GDD', value: 'Pierre Bernard' }), 'Parrain');
  assert.equal(gedcomFieldLabel({ tag: '_GMM', value: 'Marie Bernard' }), 'Marraine');
  assert.equal(gedcomFieldLabel({ tag: '_WGT', value: '3 kg 900' }), 'Poids');
  assert.equal(gedcomFieldLabel({ tag: '_SIZ', value: '49cm' }), 'Taille');
  assert.equal(gedcomFieldLabel({ tag: '_WGT', value: '+ de 4 kg' }), 'Poids');
  assert.equal(gedcomFieldLabel({ tag: '_SIZ', value: 'Grand' }), 'Taille');
  assert.equal(gedcomFieldLabel({ tag: 'AGNC', value: 'Accident' }, 'DEAT'), 'Circonstances');
  assert.equal(gedcomFieldLabel({ tag: 'MARC', value: '' }), 'Contrat de mariage');
  assert.equal(associationRole('godfather'), 'Parrain');
  assert.equal(associationRole('Témoin'), 'Témoin');
});

test('a time told in words is told apart from a time of the clock', () => {
  for (const time of ['8h15', '08:15', '16 h 00', '23H59', '16h00?']) assert.ok(isClockTime(time), time);
  for (const time of ['Minuit', 'Deux heures avant l’aurore', '25h00', '']) assert.ok(!isClockTime(time), time);
});

test('dates drop the leading zero of the day', () => {
  assert.equal(formatGedcomDate('09 AUG 1958'), '9 août 1958');
  assert.equal(formatGedcomDate('ABT 1905'), 'vers 1905');
});

test('places read town first when the header lists jurisdictions from largest to smallest', () => {
  const project = parseGedcom([
    '0 HEAD', '1 SOUR CENT FAMILLES', '1 PLAC', '2 FORM Country, Town',
    '0 @1@ INDI', '1 NAME Paul_Émile/Garnier/', '2 SURN Garnier', '1 BIRT', '2 PLAC Drôme,Nyons', '0 TRLR',
  ].join('\n'));
  const person = project.people.get('@1@');
  assert.equal(person.name, 'Paul Émile Garnier');
  assert.equal(person.place, 'Nyons, Drôme');
  assert.equal(project.peopleByName.get(nameKey('Paul-Émile Garnier')), person);
  assert.equal(formatPlace(',Vincennes (94)', true), 'Vincennes (94)');
  assert.equal(formatPlace('Thonon 74,', false), 'Thonon 74');
});
