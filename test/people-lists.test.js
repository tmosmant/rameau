import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { filterGroups, groupPeople, peopleGroups, treeStatistics } from '../src/people-lists.js';

const project = parseGedcom(`0 HEAD
1 PLAC
2 FORM Country, Town
0 @A@ INDI
1 NAME Jean /Dépierre/
1 SEX M
1 BIRT
2 DATE 1 JAN 1800
2 PLAC Savoie,Habère-Poche
1 DEAT
2 DATE 1 JAN 1860
2 PLAC ,Habère Poche
1 OCCU Laboureur
0 @B@ INDI
1 NAME Marie /DEPIERRE/
1 SEX F
1 BIRT
2 DATE 1 JAN 1780
2 PLAC Savoie,Bozel
0 @C@ INDI
1 NAME Luce /Dépierre/
1 SEX F
1 BIRT
2 DATE 1 JAN 1802
0 @D@ INDI
1 NAME Inconnue
0 @E@ INDI
1 NAME Luc /Roy/
1 SEX M
1 BIRT
2 DATE 1 JAN 1980
1 DEAT
2 DATE 1 JAN 1990
0 @F1@ FAM
1 HUSB @A@
1 WIFE @C@
1 MARR
2 DATE 1 JAN 1825
2 PLAC Savoie,Bozel
0 TRLR`);

test('groups surnames whatever the accents and case, nameless people last', () => {
  const groups = peopleGroups(project, 'names');
  assert.deepEqual(groups.map(group => [group.name, group.people.size]), [['Dépierre', 3], ['Roy', 1], ['', 1]]);
  assert.deepEqual([groups[0].from, groups[0].to], [1780, 1860]);
  assert.deepEqual(groupPeople(project, groups[0]).map(item => item.person.id), ['@B@', '@A@', '@C@']);
});

test('groups places by town and tells births from weddings', () => {
  const groups = peopleGroups(project, 'places');
  const [bozel, habere] = [groups.find(group => group.name === 'Bozel'), groups.find(group => group.key === 'habere poche')];
  assert.equal(bozel.people.size, 3);
  assert.deepEqual(groupPeople(project, bozel, 'birth').map(item => item.person.id), ['@B@']);
  assert.equal(habere.people.size, 1);
  assert.deepEqual(filterGroups(groups, 'habère-p').map(group => group.key), ['habere poche']);
});

test('lists occupations', () => {
  assert.deepEqual(peopleGroups(project, 'jobs').map(group => group.name), ['Laboureur']);
});

test('averages leave out recent births, whose long lives are not over', () => {
  const stats = treeStatistics(project, null, 2026);
  assert.equal(Math.round(stats.lifespan.value), 60);
  assert.equal(stats.lifespan.count, 1);
  assert.deepEqual([Math.round(stats.weddingAge.men.value), Math.round(stats.weddingAge.women.value)], [25, 23]);
  assert.deepEqual([stats.people, stats.men, stats.women, stats.oldest.years], [5, 2, 2, 60]);
});
