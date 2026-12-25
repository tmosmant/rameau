import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { exportGedcom } from '../src/person-editor.js';
import { dateInputText, newItem, newNote, newSource, parseDateInput, readPersonForm, savePersonForm } from '../src/person-form.js';

const centFamilles = parseGedcom([
  '0 HEAD', '1 SOUR CENT FAMILLES', '1 GEDC', '2 VERS 5.5.1', '1 PLAC', '2 FORM Département,Ville',
  '0 @I1@ INDI', '1 NAME François_Alexis /Garcin/', '1 SEX M',
  '1 BIRT', '2 DATE 12 MAR 1890', '2 _HOR 14:30', '2 PLAC Drôme,Nyons',
  '1 CHR', '2 DATE 14 MAR 1890', '2 _GDD Pierre Garcin', '2 SOUR @S1@', '3 PAGE Acte 12',
  '1 OCCU Cultivateur', '1 DEAT', '2 AGNC Accident', '1 _UID ABC', '1 NOTE Première note', '1 FAMS @F1@',
  '0 @I2@ INDI', '1 NAME Louise /Bérard/', '1 FAMS @F1@',
  '0 @F1@ FAM', '1 HUSB @I1@', '1 WIFE @I2@', '1 MARR', '2 DATE 3 FEB 1914', '1 MARR', '2 DATE 4 FEB 1914',
  '0 @S1@ SOUR', '1 TITL État civil', '0 TRLR',
].join('\n'));

test('typed dates become GEDCOM dates and come back the way they were typed', () => {
  const cases = {
    '12/03/1890': '12 MAR 1890', '1er mars 1890': '1 MAR 1890', 'mars 1890': 'MAR 1890', '03/1890': 'MAR 1890',
    'vers 1890': 'ABT 1890', 'avant 12/03/1890': 'BEF 12 MAR 1890', 'après 1890': 'AFT 1890',
    'entre 1890 et 1895': 'BET 1890 AND 1895', 'de 1914 à 1918': 'FROM 1914 TO 1918', '1890-03-12': '12 MAR 1890',
    'ABT 1890': 'ABT 1890', '12 MAR 1890': '12 MAR 1890',
  };
  for (const [input, gedcom] of Object.entries(cases)) assert.equal(parseDateInput(input).value, gedcom, input);
  assert.throws(() => parseDateInput('31/02/1890'), /n’existe pas/);
  assert.deepEqual(parseDateInput('à la Toussaint'), { value: 'à la Toussaint', recognized: false });
  assert.equal(dateInputText('12 MAR 1890'), '12/03/1890');
  assert.equal(dateInputText('BET 1890 AND 1895'), 'entre 1890 et 1895');
  assert.equal(dateInputText('@#DFRENCH R@ 1 VEND 3'), '@#DFRENCH R@ 1 VEND 3');
});

test('the form shows every field of the person and their unions in reading order', () => {
  const { form } = readPersonForm(centFamilles, '@I1@');
  assert.equal(form.name.given, 'François Alexis');
  const birth = form.items.find(item => item.tag === 'BIRT');
  assert.deepEqual([birth.fields.DATE, birth.fields.TIME, birth.fields.PLAC], ['12/03/1890', '14:30', 'Nyons, Drôme']);
  const baptism = form.items.find(item => item.tag === 'CHR');
  assert.equal(baptism.fields._GDD, 'Pierre Garcin');
  assert.equal(baptism.extras[0].linked, 'État civil');
  assert.equal(baptism.extras[0].children[0].value, 'Acte 12');
  assert.equal(form.items.find(item => item.tag === 'DEAT').fields.AGNC, 'Accident');
  assert.deepEqual(form.unions[0].items.map(item => item.label), ['Mariage civil', 'Mariage religieux']);
  assert.deepEqual(form.extras.map(extra => extra.label), ['Identifiant unique']);
  assert.equal(form.notes[0].text, 'Première note');
});

test('saving writes only what changed and keeps the file’s own conventions', () => {
  const { form, initial } = readPersonForm(centFamilles, '@I1@');
  const birth = form.items.find(item => item.tag === 'BIRT');
  birth.fields.DATE = 'vers 1891';
  birth.fields.PLAC = 'Valréas, Vaucluse';
  const baptism = form.items.find(item => item.tag === 'CHR');
  baptism.fields._GMM = 'Marie Faure';
  baptism.extras[0].children[0].value = 'Acte 13';
  const burial = newItem('BURI');
  burial.fields.DATE = '15 juin 1960';
  form.items.push(burial);
  form.items = form.items.filter(item => item.tag !== 'OCCU');
  form.extras = [];
  form.notes.push({ ...newNote(), text: 'Seconde note' });
  form.unions[0].items[1].fields.PLAC = 'Nyons, Drôme';
  const saved = savePersonForm(centFamilles, form, initial);
  const text = exportGedcom(saved.project);
  assert.match(text, /1 NAME François_Alexis \/Garcin\//);
  assert.match(text, /2 DATE ABT 1891\r\n2 _HOR 14:30\r\n2 PLAC Vaucluse,Valréas/);
  assert.match(text, /2 _GMM Marie Faure/);
  assert.match(text, /3 PAGE Acte 13/);
  assert.match(text, /1 BURI\r\n2 DATE 15 JUN 1960/);
  assert.doesNotMatch(text, /OCCU|_UID/);
  assert.match(text, /1 NOTE Seconde note/);
  assert.match(text, /2 DATE 4 FEB 1914\r\n2 PLAC Drôme,Nyons/);
  assert.match(text, /1 DEAT\r\n2 AGNC Accident/);
});

test('cards with nothing in them still record that the event happened, and errors point to the field', () => {
  const { form, initial } = readPersonForm(centFamilles, null, { given: 'Zoé' });
  form.items.push(newItem('DEAT'));
  const custom = newItem('EVEN');
  form.items.push(custom);
  assert.throws(() => savePersonForm(centFamilles, form, initial), error => error.field.uid === custom.uid && error.field.field === 'TYPE');
  custom.fields.TYPE = 'Service militaire';
  form.items[0].fields.DATE = '30/02/1900';
  assert.throws(() => savePersonForm(centFamilles, form, initial), error => error.field.field === 'DATE');
  form.items[0].fields.DATE = '';
  const { project, id } = savePersonForm(centFamilles, form, initial);
  const record = project.people.get(id).node;
  assert.deepEqual(record.children.map(child => child.tag), ['NAME', 'DEAT', 'EVEN']);
  assert.equal(record.children[1].value, 'Y');
});

test('a source can be added to an event, as text in a file that writes them so', () => {
  const project = parseGedcom([
    '0 HEAD', '1 SOUR CENT FAMILLES', '1 GEDC', '2 VERS 5.5',
    '0 @1@ INDI', '1 NAME Paul/Roy/', '1 BIRT', '2 DATE 1900', '2 SOUR Directe', '1 DEAT', '2 DATE 1970', '1 FAMS @3@',
    '0 @2@ INDI', '1 NAME Anne/Blanc/', '1 FAMS @3@',
    '0 @3@ FAM', '1 HUSB @1@', '1 WIFE @2@', '1 MARR', '2 DATE 1925', '1 MARR', '2 MARR', '3 SOUR État civil de Bozel', '0 TRLR',
  ].join('\n'));
  const { form, initial } = readPersonForm(project, '@1@');
  const [birth, death] = form.items;
  const religious = form.unions[0].items[1];
  assert.deepEqual(birth.sources.map(source => source.text), ['Directe']);
  assert.deepEqual(religious.sources.map(source => source.text), ['État civil de Bozel']);
  assert.deepEqual([birth.extras, religious.extras], [[], []]);
  assert.equal(exportGedcom(savePersonForm(project, form, initial).project), exportGedcom(project));
  birth.sources[0].text = 'Livret de famille';
  death.sources.push({ ...newSource(), text: ' Archives de Moûtiers ' }, newSource());
  religious.sources.push({ ...newSource(), text: 'Faire-part' });
  const text = exportGedcom(savePersonForm(project, form, initial).project);
  assert.match(text, /1 BIRT\r\n2 DATE 1900\r\n2 SOUR Livret de famille\r\n1 DEAT\r\n2 DATE 1970\r\n2 SOUR Archives de Moûtiers\r\n1 FAMS/);
  assert.match(text, /2 MARR\r\n3 SOUR État civil de Bozel\r\n3 SOUR Faire-part/);
  birth.sources = [];
  religious.sources = [];
  assert.doesNotMatch(exportGedcom(savePersonForm(project, form, initial).project), /Livret|2 MARR|Faire-part/);
});

test('sources become shared records in files that use them', () => {
  const { form, initial } = readPersonForm(centFamilles, '@I1@');
  const birth = form.items.find(item => item.tag === 'BIRT');
  birth.sources.push({ ...newSource(), text: 'État civil' }, { ...newSource(), text: 'Livret de famille' });
  form.items.find(item => item.tag === 'DEAT').sources.push({ ...newSource(), text: 'Livret de famille' });
  const saved = savePersonForm(centFamilles, form, initial).project;
  const text = exportGedcom(saved);
  assert.match(text, /2 SOUR @S1@\r\n2 SOUR @S2@/);
  assert.equal(text.match(/1 TITL Livret de famille/g).length, 1);
  assert.deepEqual(readPersonForm(saved, '@I1@').form.items.find(item => item.tag === 'BIRT').sources.map(source => source.text), ['État civil', 'Livret de famille']);
});

test('saving leaves the empty events written by other software as they are', () => {
  const project = parseGedcom('0 HEAD\n0 @1@ INDI\n1 NAME Paul/Roy/\n1 FAMS @2@\n0 @2@ FAM\n1 HUSB @1@\n1 MARR\n1 DIV\n0 TRLR');
  const { form, initial } = readPersonForm(project, '@1@');
  form.items.push(newItem('DEAT'));
  const text = exportGedcom(savePersonForm(project, form, initial).project);
  assert.match(text, /1 MARR\r\n1 DIV\r\n/);
  assert.match(text, /1 DEAT Y/);
});

test('a profile becomes confidential and back, other restrictions stay', async () => {
  const { isConfidential } = await import('../src/gedcom.js');
  const mark = (lines, confidential) => {
    const project = parseGedcom(['0 HEAD', '1 GEDC', '2 VERS 7.0', '0 @I1@ INDI', '1 NAME Paul /Rivet/', ...lines, '0 TRLR'].join('\n'));
    const { form, initial } = readPersonForm(project, '@I1@');
    assert.equal(form.confidential, !confidential);
    form.confidential = confidential;
    const person = savePersonForm(project, form, initial).project.people.get('@I1@').node;
    assert.equal(isConfidential(person), confidential);
    return person.children.filter(child => child.tag === 'RESN').map(child => child.value);
  };
  assert.deepEqual(mark([], true), ['CONFIDENTIAL']);
  assert.deepEqual(mark(['1 RESN LOCKED'], true), ['LOCKED, CONFIDENTIAL']);
  assert.deepEqual(mark(['1 RESN CONFIDENTIAL'], false), []);
  assert.deepEqual(mark(['1 RESN LOCKED, CONFIDENTIAL'], false), ['LOCKED']);
  assert.deepEqual(mark(['1 RESN privacy', '1 RESN confidential'], false), []);
});

test('a profile is confirmed and back, through an export and an import', async () => {
  const { isConfirmed } = await import('../src/gedcom.js');
  const { describeChange, diffRecords } = await import('../src/history.js');
  const project = parseGedcom('0 HEAD\n0 @I1@ INDI\n1 NAME Paul /Rivet/\n0 TRLR');
  const mark = (from, confirmed) => {
    const { form, initial } = readPersonForm(from, '@I1@');
    assert.equal(form.confirmed, !confirmed);
    assert.deepEqual(form.extras, []);
    form.confirmed = confirmed;
    return savePersonForm(from, form, initial).project;
  };
  const confirmed = mark(project, true);
  assert.deepEqual(describeChange(confirmed, diffRecords(project.roots, confirmed.roots))[0].lines, [{ label: 'Fiche confirmée', before: '', after: 'Oui' }]);
  const text = exportGedcom(confirmed);
  assert.match(text, /1 _CONFIRMED Y\r\n/);
  const back = parseGedcom(text);
  assert.equal(isConfirmed(back.people.get('@I1@').node), true);
  assert.doesNotMatch(exportGedcom(mark(back, false)), /_CONFIRMED/);
});
