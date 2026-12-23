import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { departmentOf } from '../src/departments.js';
import { parseGedcom } from '../src/gedcom.js';
import { readPersonFields } from '../src/person-editor.js';
import { completeFromSoldier, listDay, loadSoldiers, matchSoldiers, readSoldier, shardCount, shardOf, soldierCandidates } from '../src/soldiers.js';

// Every name here is made up.
const man = (id, name, birth, more = '') => `0 @${id}@ INDI\n1 NAME ${name}\n1 SEX M\n1 BIRT\n2 DATE ${birth}\n${more}`;
const project = parseGedcom(['0 HEAD', man('A', 'Paul Louis /Rivet-Collomb/', '12 APR 1893'), man('B', 'Jean /Rivet/', '1890', '2 PLAC Modane, Savoie, France\n'),
  man('C', 'Luc /Rivet/', '1890', '1 DEAT\n2 DATE 1950\n'), man('D', 'Marc /Rivet/', '1930'), man('E', 'Rose /Rivet/', '1890').replace('SEX M', 'SEX F'),
  man('F', 'Léon /Rivet/', 'ABT 1890', '1 DEAT\n2 DATE 3 SEP 1916\n'), man('G', 'Jules /Rivet/', '1891', '1 RESN confidential\n'), '0 TRLR'].join('\n').replace(/\n+/g, '\n'));
const line = (over = {}) => Object.values({ surname: 'RIVET', given: 'Jean Marie', birth: '18900302', town: 'Modane', department: '73', death: '19160903', place: 'Fleury', where: '55', unit: "54e régiment d'infanterie", ark: 'm0052aaaaaaaaaaa', ...over }).join('\t');
const match = (...lines) => matchSoldiers(project, soldierCandidates(project), lines).map(({ id, level, soldier }) => [id, level, soldier.ark]);

test('only the men who may have died in the war are compared', () => {
  assert.deepEqual(soldierCandidates(project).map(person => person.id), ['@A@', '@B@', '@F@']);
});

test('a line of the list is read, with the places as Rameau writes them', () => {
  const soldier = readSoldier(line());
  assert.equal(soldier.surname, 'Rivet');
  assert.deepEqual([soldier.birth, soldier.death], [{ date: '2 MAR 1890', place: 'Modane, Savoie' }, { date: '3 SEP 1916', place: 'Fleury, Meuse' }]);
  assert.equal(readSoldier(line({ town: 'Namur', department: 'Belgique' })).birth.place, 'Namur, Belgique');
  assert.deepEqual(['18930000', '18930400', ''].map(listDay), ['1893', 'APR 1893', '']);
});

test('the same day is enough; otherwise the year and the place must agree', () => {
  assert.deepEqual(match(line({ surname: 'RIVET COLLOMB', given: 'Paul', birth: '18930412', town: 'Tours', department: '37' })), [['@A@', 3, 'm0052aaaaaaaaaaa']]);
  assert.deepEqual(match(line({ surname: 'RIVET COLLOMB', given: 'Paul', birth: '18930413' })), []);
  assert.deepEqual(match(line()), [['@B@', 2, 'm0052aaaaaaaaaaa']]);
  assert.deepEqual(match(line({ town: 'Aime' })), [['@B@', 2, 'm0052aaaaaaaaaaa']]);
  assert.deepEqual(match(line({ town: 'Tours', department: '37' }), line({ birth: '18910302' }), line({ given: 'Pierre' })), []);
  assert.deepEqual(match(line({ given: 'Léon', birth: '18880101' })), [['@F@', 3, 'm0052aaaaaaaaaaa']]);
  assert.deepEqual(match(line({ given: 'Léon', birth: '18880101', death: '19160904' })), []);
});

test('completing a profile keeps the record as its source, which is then not reported again', () => {
  const [found] = matchSoldiers(project, soldierCandidates(project), [line()]);
  assert.equal(found.url, 'https://www.memoiredeshommes.defense.gouv.fr/ark:/40699/m0052aaaaaaaaaaa');
  const { project: next } = completeFromSoldier(project, '@B@', found);
  const fields = readPersonFields(next.people.get('@B@').node);
  assert.deepEqual([fields.birthDate, fields.birthPlace, fields.deathDate, fields.deathPlace], ['2 MAR 1890', 'Modane, Savoie, France', '3 SEP 1916', 'Fleury, Meuse']);
  assert.deepEqual(matchSoldiers(next, soldierCandidates(next), [line()]), []);
});

test('only the files of these surnames are asked for, once each', async () => {
  const asked = [];
  const get = async url => (asked.push(url), new Response(gzipSync(line())));
  const people = soldierCandidates(project);
  assert.equal((await loadSoldiers(people, get)).length, 2);
  await loadSoldiers(people, get);
  assert.deepEqual(asked.sort(), [...new Set(people.map(person => `/soldats/${shardOf(person.surname)}.bin`))].sort());
  assert.equal(shardOf('Rivet-Collomb'), shardOf('RIVET COLLOMB'));
  await assert.rejects(loadSoldiers([{ surname: 'Autre' }], async () => new Response('', { status: 404 })), /liste des soldats/);
});

test('the list is complete in the folder that goes online', () => {
  const folder = new URL('../public/soldats/', import.meta.url);
  assert.ok(existsSync(folder));
  assert.equal(readdirSync(folder).length, shardCount);
});

test('the department of a place', () => {
  const places = { 'Modane, Savoie, France': '73', 'Modane (73), France': '73', '73500 Modane': '73', 'Vienne, Isère': '38', Paris: '75', 'Rouen, Seine-Inférieure': '76', 'Ajaccio (2A)': '20', 'Dijon, Côte-d’Or': '21', 'Vienne, Autriche': '', Modane: '', '': '' };
  for (const [place, code] of Object.entries(places)) assert.equal(departmentOf(place), code, place);
});
