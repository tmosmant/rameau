import assert from 'node:assert/strict';
import test from 'node:test';
import { canFindDeath, completeFromDeath, deathQuery, readDeaths, readFileDate } from '../src/deaths.js';
import { parseGedcom } from '../src/gedcom.js';
import { readPersonFields } from '../src/person-editor.js';

// Every name here is made up.
const project = parseGedcom(`0 HEAD
0 @A@ INDI
1 NAME Paul Louis /Rivet/
1 SEX M
1 BIRT
2 DATE 4 NOV 1925
0 @B@ INDI
1 NAME Anne /Rivet/
1 BIRT
2 DATE 1700
0 @C@ INDI
1 NAME Luc /Rivet/
1 BIRT
2 DATE 2001
0 @D@ INDI
1 NAME Rose /Rivet/
1 BIRT
2 DATE ABT 1930
2 PLAC Nantes
1 DEAT
2 DATE 2005
0 @E@ INDI
1 NAME Marc /Rivet/
1 BIRT
2 DATE 1 JAN 1900
2 PLAC Tours
1 DEAT
2 DATE 2 FEB 1980
2 PLAC Tours
0 @F@ INDI
1 NAME Jean /Rivet/
0 @G@ INDI
1 NAME Zoé /Rivet/
1 BIRT
2 DATE 1890
1 DEAT
2 DATE 1944
0 @H@ INDI
1 NAME Léa /Rivet/
1 DEAT
2 DATE 1971
0 TRLR`);
const person = id => project.people.get(`@${id}@`);
const place = (city, departmentCode, country = 'France') => ({ city, departmentCode, country });
const entry = (over = {}) => ({
  id: 'x', name: { first: ['Paul', 'Louis'], last: 'RIVET' }, sex: 'M', birth: { date: '19251104', location: place('TOURS', '37') },
  death: { date: '20050312', certificateId: '42', age: 79, location: place(['Lyon', 'Lyon 3e'], '69') }, ...over,
});
const answer = (...persons) => persons;

test('only those the file may hold are looked for, and never a young person', () => {
  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].filter(id => canFindDeath(project, person(id), 2026)), ['A', 'D', 'H']);
});

test('the search asks for the name and the years', () => {
  assert.deepEqual(deathQuery(project, person('A')), { lastName: 'Rivet', firstName: 'Paul', birth: [1923, 1927] });
  assert.deepEqual(deathQuery(project, person('H')), { lastName: 'Rivet', firstName: 'Léa', death: [1970, 1973] });
});

test('the dates of the file are read, even incomplete', () => {
  assert.deepEqual(['19251104', '19251100', '19250000', '00000000', undefined].map(readFileDate), ['4 NOV 1925', 'NOV 1925', '1925', '', '']);
});

test('the likeliest person comes first; another sex or another age is left out', () => {
  const found = readDeaths(project, person('A'), answer(
    entry({ id: 'near', birth: { date: '19260101' } }), entry(), entry({ id: 'her', sex: 'F' }), entry({ id: 'old', birth: { date: '18900101' } }),
  ));
  assert.deepEqual(found.map(({ id, sameBirth }) => [id, sameBirth]), [['x', true], ['near', false]]);
  assert.equal(found[0].surname, 'Rivet');
  assert.equal(found[0].death.place, 'Lyon (69), France');
});

test('completing a profile adds what is missing and says where it comes from', () => {
  const [found] = readDeaths(project, person('A'), answer(entry()));
  const { project: next } = completeFromDeath(project, '@A@', found);
  const fields = readPersonFields(next.people.get('@A@').node);
  assert.deepEqual([fields.birthDate, fields.birthPlace, fields.deathDate, fields.deathPlace], ['4 NOV 1925', 'Tours (37), France', '12 MAR 2005', 'Lyon (69), France']);
  assert.match(JSON.stringify(next.roots), /Fichier des décès de l’INSEE, acte n° 42/);
  assert.equal(readPersonFields(person('A').node).deathDate, '');
});

test('a vague date becomes exact, a typed place stays', () => {
  const [found] = readDeaths(project, person('D'), answer(entry({ sex: 'F', birth: { date: '19310203', location: place('Brest', '29') } })));
  const { project: next } = completeFromDeath(project, '@D@', found);
  const fields = readPersonFields(next.people.get('@D@').node);
  assert.deepEqual([fields.birthDate, fields.birthPlace, fields.deathDate], ['3 FEB 1931', 'Nantes', '12 MAR 2005']);
});
