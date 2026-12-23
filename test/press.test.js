import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { paperDate, paperUrl, pressQuery, pressSearch, readExcerpt, readPapers, searchPress } from '../src/press.js';

const project = parseGedcom(`0 HEAD
0 @A@ INDI
1 NAME Jean "Jo" Marie /Morel/
1 BIRT
2 DATE 1850
2 PLAC Chambéry (73), Savoie
1 DEAT
2 DATE 1910
0 @B@ INDI
1 NAME Luc /Morel/
0 @C@ INDI
1 NAME Zoé /Morel/
1 BIRT
2 DATE 1960
0 TRLR`);
const person = id => project.people.get(`@${id}@`);
const record = (ark, title, date) => `<srw:record><srw:recordData><dc:date>${date}</dc:date><dc:title>${title}</dc:title></srw:recordData><uri>${ark}</uri></srw:record>`;
const answer = `<srw:searchRetrieveResponse><srw:numberOfRecords>26</srw:numberOfRecords><srw:records>${record('bpt6k1', 'Le Patriote &amp; l’Avenir', '1892-05-15')}${record('bpt6k2', 'Le Savoyard', '1890')}</srw:records></srw:searchRetrieveResponse>`;
const text = `<results><items><item><p_id>PAG_185</p_id><content>rien ici(...)M. &lt;span class='highlight'&gt;Jean Morel&lt;/span&gt;, d&amp;apos;Aix &amp;lt;b&amp;gt;(...)fin</content></item></items></results>`;

test('the search asks for the usual first name near the town, during the life', () => {
  const search = pressSearch(project, person('A'));
  assert.deepEqual(search, { names: ['Jean Morel', 'Morel Jean'], town: 'Chambéry', from: 1848, to: 1912 });
  assert.equal(pressQuery(search), '((text adj "Jean Morel" prox/unit=word/distance=30 text adj "Chambéry") or (text adj "Morel Jean" prox/unit=word/distance=30 text adj "Chambéry")) and dc.type any "fascicule" and dc.date >= "1848" and dc.date <= "1912"');
  assert.equal(pressQuery({ ...search, town: '' }), '(text adj "Jean Morel" or text adj "Morel Jean") and dc.type any "fascicule" and dc.date >= "1848" and dc.date <= "1912"');
  assert.equal(pressSearch(project, person('B')), null);
  assert.equal(pressSearch(project, person('C')), null);
});

test('the answers are read, without trusting their markup', () => {
  assert.deepEqual(readPapers(answer), { total: 26, papers: [{ ark: 'bpt6k1', title: 'Le Patriote & l’Avenir', date: '1892-05-15' }, { ark: 'bpt6k2', title: 'Le Savoyard', date: '1890' }] });
  assert.throws(() => readPapers('<html>panne</html>'));
  assert.deepEqual(readExcerpt(text), { page: 185, parts: [{ text: 'M. ', found: false }, { text: 'Jean Morel', found: true }, { text: ", d'Aix <b>", found: false }] });
  assert.equal(readExcerpt('<results><items/></results>'), null);
});

test('dates and addresses of the papers', () => {
  assert.deepEqual(['1892-05-15', '1892-05', '1892', '1887-1891'].map(paperDate), ['15 mai 1892', 'mai 1892', '1892', '1887-1891']);
  assert.equal(paperUrl({ ark: 'bpt6k1', page: 3 }, 'Jean Morel'), 'https://gallica.bnf.fr/ark:/12148/bpt6k1/f3.item.r=Jean%20Morel');
});

test('a paper keeps its place without a passage, and a refusal is explained', async t => {
  let status = 200;
  t.mock.method(globalThis, 'fetch', async url => {
    if (status !== 200) return new Response('', { status });
    if (url.includes('/recherche/')) return new Response(answer);
    return url.includes('bpt6k1') ? new Response(text) : new Response('', { status: 500 });
  });
  const search = pressSearch(project, person('A'));
  const { total, papers } = await searchPress(search);
  assert.equal(total, 26);
  assert.deepEqual(papers.map(({ page, parts }) => [page, Boolean(parts)]), [[185, true], [undefined, false]]);
  status = 429;
  await assert.rejects(searchPress(search), /Attends une minute/);
  status = 503;
  await assert.rejects(searchPress(search), /ne répond pas/);
});
