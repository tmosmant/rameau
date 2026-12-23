import assert from 'node:assert/strict';
import test from 'node:test';
import { searchLinks, searchable } from '../src/online-search.js';
import { parseGedcom } from '../src/gedcom.js';

// Every name here is made up.
const project = parseGedcom(`0 HEAD
0 @A@ INDI
1 NAME Jean Baptiste /Rivet/
1 BIRT
2 DATE 12 MAR 1850
2 PLAC 73000 Chambéry (Savoie), Savoie, France
1 DEAT
2 DATE ABT 1910
2 PLAC Lyon, Rhône, France
0 @B@ INDI
1 NAME Anne /Colin & Fils/
1 BAPM
2 DATE 1700
0 @C@ INDI
1 NAME Luc /Rivet/
1 BIRT
2 DATE BEF 1800
1 BURI
2 DATE 1802
2 PLAC Tours
0 @D@ INDI
1 NAME Rose //
0 @E@ INDI
1 NAME Marc /Rivet/
1 BIRT
2 DATE 1980
0 @F@ INDI
1 NAME Paul /Rivet/
0 TRLR`);
const person = id => project.people.get(`@${id}@`);
const queries = id => Object.fromEntries(searchLinks(project, person(id), ['ancestry', 'geneanet', 'familysearch'])
  .map(({ site, url }) => [site, Object.fromEntries(new URL(url).searchParams)]));

test('the name, years and place are filled in on each site', () => {
  assert.deepEqual(queries('A'), {
    geneanet: { go: '1', nom: 'Rivet', prenom: 'Jean Baptiste', prenom_operateur: 'or', place__0__: 'Chambéry', type_periode: 'between', from: '1848', to: '1915' },
    familysearch: {
      'q.givenName': 'Jean Baptiste', 'q.surname': 'Rivet', 'q.birthLikePlace': 'Chambéry, Savoie, France',
      'q.birthLikeDate.from': '1848', 'q.birthLikeDate.to': '1852',
    },
    ancestry: { name: 'Jean Baptiste_Rivet', birth: '1850_Chambéry, Savoie, France', death: '1910_Lyon, Rhône, France' },
  });
});

test('a baptism stands for the birth, and a burial for the death', () => {
  const { geneanet, ancestry } = queries('B');
  assert.deepEqual([geneanet.nom, geneanet.from, geneanet.to, ancestry.birth], ['Colin & Fils', '1698', '1792', '1700']);
  const buried = queries('C');
  assert.deepEqual([buried.geneanet.from, buried.geneanet.to, buried.geneanet.place__0__], ['1710', '1804', 'Tours']);
  assert.equal(buried.familysearch['q.deathLikeDate.from'], '1800');
  assert.equal(buried.ancestry.birth, undefined);
});

test('without any date or place, the name is enough', () => {
  assert.deepEqual(queries('F').geneanet, { go: '1', nom: 'Rivet', prenom: 'Paul', prenom_operateur: 'or' });
});

test('only the chosen sites are offered, never for someone who may be alive', () => {
  assert.deepEqual(searchLinks(project, person('A'), ['ancestry']).map(({ name }) => name), ['Ancestry']);
  assert.deepEqual(['A', 'D', 'E', 'F'].map(id => searchable(person(id), 2026)), ['yes', 'unnamed', 'living', 'yes']);
});

test('the censuses are offered to those who lived between 1836 and 1936', () => {
  const [census] = searchLinks(project, person('A'), ['census', 'deaths']);
  assert.deepEqual(Object.fromEntries(new URL(census.url).searchParams), { es_names: 'Rivet', es_forenames: 'Jean', es_locations: 'Chambéry' });
  assert.deepEqual(['B', 'C', 'E', 'F'].map(id => searchLinks(project, person(id), ['census']).length), [0, 0, 0, 1]);
});
