import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAct, checkDate, correctAct, joinActs, matchAct, planAct, readAct, roleText, splitActs } from '../src/acts.js';
import { demo } from '../src/demo.js';
import { parseGedcom } from '../src/gedcom.js';
import { familyOverview } from '../src/kinship.js';
import { emptyTree, exportGedcom } from '../src/person-editor.js';
import { fromRepublican } from '../src/republican.js';

const person = (id, role, prenoms, nom, sexe, more = {}) => ({
  id, role, prenoms, nom, sexe, age: '', metier: '', residence: '', naissance_date: '', naissance_lieu: '', deces_date: '', deces_lieu: '', feu: false, pere: '', mere: '', ...more,
});

// The answers of the model to two invented acts.
const birth = () => readAct({
  type: 'naissance', date: '13/03/1928', lieu: 'Tours', personnes: [
    person('p1', 'sujet', 'André Gustave', 'MOREAU', 'M', { naissance_date: '12/03/1928', naissance_lieu: 'Tours', deces_date: '04/11/2005', deces_lieu: 'Tours', pere: 'p2', mere: 'p3', residence: '14 rue Colbert, Tours' }),
    person('p2', 'père', 'Gustave Émile', 'MOREAU', 'M', { metier: 'charron', naissance_date: '03/06/1899', naissance_lieu: 'Loches, Indre-et-Loire' }),
    person('p3', 'mère', 'Berthe Louise', 'LEFÈVRE', 'F', { metier: 'couturière', naissance_date: '21/01/1902', naissance_lieu: 'Amboise' }),
    person('p4', 'épouse', 'Lucie Marie', 'BERNARD', 'F'),
  ], mariages: [{ epoux: 'p2', epouse: 'p3', date: '', lieu: '' }, { epoux: 'p1', epouse: 'p4', date: '17/07/1954', lieu: 'Amboise' }],
});
const wedding = () => readAct({
  type: 'mariage', date: '12 germinal an VI', lieu: 'Vouvray', personnes: [
    person('p1', 'sujet', 'Jean', 'Rousseau', 'M', { age: '26', metier: 'vigneron', pere: 'p2', mere: 'p3' }),
    person('p2', 'autre', 'Pierre', 'Rousseau', 'M', { feu: true }), person('p3', 'autre', 'Marie', 'Guérin', 'F'),
    person('p4', 'sujet', 'Anne', 'Breton', 'F', { age: '22 ans', pere: 'p5' }), person('p5', 'autre', 'Louis', 'Breton', 'M'),
    person('p6', 'témoin', 'Mathurin', 'Rousseau', 'M'), person('p7', 'témoin', 'François', 'Petit', 'M'),
  ], mariages: [{ epoux: 'p1', epouse: 'p4', date: '', lieu: '' }],
});
const byName = (project, name) => [...project.people.values()].filter(item => item.name === name);
const event = (record, tag, field) => record.children.find(node => node.tag === tag)?.children.find(node => node.tag === field)?.value;

test('Republican dates become ordinary ones', () => {
  assert.equal(fromRepublican('12 germinal an VI'), '01/04/1798');
  assert.equal(fromRepublican('1er vendémiaire an 1'), '22/09/1792');
  assert.equal(fromRepublican('18 Brumaire de l’an VIII'), '09/11/1799');
  assert.equal(fromRepublican('10 nivôse an XIV'), '31/12/1805');
  assert.equal(fromRepublican('12 mars 1890'), null);
  assert.equal(checkDate('31/02/1890').value, '');
  assert.ok(checkDate('à la Toussaint').error);
});

test('the people of an act are recognized through their names, dates and relatives', () => {
  const project = parseGedcom(demo);
  const matches = matchAct(project, birth());
  assert.equal(project.people.get(matches.get('p1').best).name, 'André Moreau');
  assert.equal(matches.get('p1').sure, true);
  assert.equal(project.people.get(matches.get('p4').best).name, 'Lucie Bernard');
  assert.equal(matches.get('p2').best, null);
});

test('an act completes known profiles and creates the missing relatives', () => {
  const project = parseGedcom(demo);
  const plan = planAct(project, birth());
  const [andre, father, , lucie] = plan.people;
  assert.equal(father.target, 'new');
  assert.deepEqual(andre.rows.map(row => [row.field, row.state]), [['given', 'refine'], ['deathPlace', 'add'], ['source', 'add'], ['father', 'add'], ['mother', 'add']]);
  assert.deepEqual(lucie.rows.map(row => row.field), ['given']);
  const { project: next, subject } = applyAct(project, plan);
  const saved = next.people.get(subject);
  assert.equal(next.people.size, project.people.size + 2);
  assert.equal(saved.name, 'André Gustave Moreau');
  assert.equal(event(saved.node, 'BIRT', 'DATE'), '12 MAR 1928');
  assert.equal(event(saved.node, 'BIRT', 'PLAC'), 'Tours, France');
  assert.equal(event(saved.node, 'DEAT', 'PLAC'), 'Tours, France');
  const { origins, unions } = familyOverview(next, subject);
  assert.deepEqual(origins[0].parents.map(id => next.people.get(id).name), ['Gustave Émile Moreau', 'Berthe Louise Lefèvre']);
  assert.equal(unions.length, 1);
  assert.equal(event(unions[0].family.node, 'MARR', 'PLAC'), 'Amboise, France');
  // A second reading of the same act has nothing left to add.
  const again = planAct(next, birth());
  assert.deepEqual([...again.people, ...again.marriages].flatMap(part => part.rows), []);
  assert.equal(parseGedcom(exportGedcom(next)).people.size, next.people.size);
});

test('what contradicts the tree is shown but not ticked', () => {
  const project = parseGedcom(demo.replace('12 MAR 1928', '12 APR 1928').replace('4 NOV 2005', '4 NOV 2006'));
  const act = birth();
  const plan = planAct(project, act, { targets: new Map([['p1', '@I1@']]) });
  const rows = plan.people[0].rows.filter(row => row.field.endsWith('Date'));
  assert.deepEqual(rows.map(row => [row.field, row.state, row.checked, row.current]), [['birthDate', 'conflict', false, '12/04/1928'], ['deathDate', 'conflict', false, '04/11/2006']]);
  const { project: next } = applyAct(project, plan);
  assert.equal(event(next.people.get('@I1@').node, 'BIRT', 'DATE'), '12 APR 1928');
  const forced = planAct(project, act, { targets: new Map([['p1', '@I1@']]), checks: new Map([['p1.birthDate', true]]) });
  assert.equal(event(applyAct(project, forced).project.people.get('@I1@').node, 'BIRT', 'DATE'), '12 MAR 1928');
});

test('a wedding starts a tree, with ages and deaths deduced from the act', () => {
  const act = wedding();
  assert.equal(roleText(act, act.people[1]), 'Père de Jean');
  const elided = wedding();
  elided.people[0].given = 'André';
  assert.equal(roleText(elided, elided.people[1]), 'Père d’André');
  const { project, subject } = applyAct(emptyTree(), planAct(emptyTree(), act), { note: 'Texte lu' });
  assert.equal(project.people.size, 5);
  const jean = project.people.get(subject);
  assert.equal(jean.name, 'Jean Rousseau');
  assert.equal(event(jean.node, 'BIRT', 'DATE'), 'ABT 1772');
  assert.equal(event(byName(project, 'Pierre Rousseau')[0].node, 'DEAT', 'DATE'), 'BEF 1 APR 1798');
  const [union] = familyOverview(project, subject).unions;
  assert.equal(event(union.family.node, 'MARR', 'DATE'), '1 APR 1798');
  assert.equal(event(union.family.node, 'MARR', '_WT1'), 'Mathurin Rousseau');
  assert.equal(jean.node.children.find(node => node.tag === 'NOTE').value, 'Texte lu');
  assert.equal(byName(project, 'Anne Breton').length, 1);
});

test('homonyms are proposed without choosing, and generations are not mixed up', () => {
  const twins = parseGedcom(['0 HEAD', '0 @I1@ INDI', '1 NAME Jean /Rousseau/', '1 SEX M', '0 @I2@ INDI', '1 NAME Jean /Rousseau/', '1 SEX M',
    '0 @I3@ INDI', '1 NAME Anne /Breton/', '1 SEX F', '1 BIRT', '2 DATE 1850', '0 TRLR'].join('\n'));
  const plan = planAct(twins, wedding());
  assert.equal(plan.people[0].target, 'new');
  assert.equal(plan.people[0].sure, false);
  assert.deepEqual(plan.people[0].candidates, ['@I1@', '@I2@']);
  // Born after the wedding.
  assert.deepEqual(plan.people[3].candidates, []);
});

test('corrections typed by the reader replace what was read', () => {
  const act = wedding();
  correctAct(act, 'p1.surname', 'Moreau');
  correctAct(act, 'm0._WT2', 'Paul Le Goff');
  correctAct(act, 'p1.birthDate', '1771');
  const { project, subject } = applyAct(emptyTree(), planAct(emptyTree(), act));
  assert.equal(project.people.get(subject).name, 'Jean Moreau');
  assert.equal(project.people.get(subject).birth, '1771');
  assert.equal(event(familyOverview(project, subject).unions[0].family.node, 'MARR', '_WT2'), 'Paul Le Goff');
});

test('a child who already has two other parents keeps them', () => {
  const project = parseGedcom(demo);
  const act = birth();
  // Philippe is already the son of André and Lucie.
  const plan = planAct(project, act, { targets: new Map([['p1', '@I5@'], ['p4', 'skip']]) });
  const father = plan.people[0].rows.find(row => row.field === 'father');
  assert.match(father.error, /déjà deux parents/);
  assert.equal(father.checked, false);
});

test('an unusable answer gives an empty act', () => {
  for (const raw of [null, {}, { personnes: 'x', mariages: [null] }, { type: '__proto__', personnes: [{}] }]) {
    const act = readAct(raw);
    assert.deepEqual([act.kind, act.people.length, planAct(emptyTree(), act).people.length], ['autre', 0, 0]);
  }
});

test('the acts of a document are told apart by their titles', () => {
  const text = '## Naissance de Jean, 1864\nLe sept mars…\n\n## **Décès de Rose** (incomplet)\nLe douze mars…';
  const acts = splitActs(text);
  assert.deepEqual(acts, [{ title: 'Naissance de Jean, 1864', text: 'Le sept mars…' }, { title: 'Décès de Rose (incomplet)', text: 'Le douze mars…' }]);
  assert.deepEqual(splitActs(joinActs(acts)), acts);
  assert.deepEqual(splitActs('Un acte sans titre\nN° 12'), [{ title: '', text: 'Un acte sans titre\nN° 12' }]);
  assert.deepEqual(splitActs(' \n'), []);
  // The end of an act begun on the page before is kept apart; a page number is not.
  assert.deepEqual(splitActs(`${'fin de l’acte précédent '.repeat(5)}\n## Mariage\nTexte`).map(({ title }) => title), ['Début du document', 'Mariage']);
  assert.deepEqual(splitActs('Folio 12\n## Mariage\nTexte'), [{ title: 'Mariage', text: 'Folio 12\nTexte' }]);
});
