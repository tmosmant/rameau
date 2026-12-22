import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProject, parseGedcom } from '../src/gedcom.js';
import { blankChart, chartGenerations } from '../src/pages/blank-chart.js';
import { linkNames, paths } from '../src/pages/footer.js';
import { kinTerm, mostGenerations } from '../src/pages/kin-terms.js';
import { origin, pages, renderPage, sitemap } from '../src/pages/render.js';
import { findRelationship } from '../src/relationship.js';
import { fromRepublican, lastRepublicanDay, republicanDay, roman, toRepublican } from '../src/republican.js';
import { parseRoute } from '../src/router.js';

const html = page => renderPage(page, '', () => '');

test('every page has what search engines show, within the length they show', () => {
  const [titles, descriptions] = [new Set(), new Set()];
  for (const page of pages) {
    assert.ok(page.title.length <= 65, `${page.path}: title of ${page.title.length}`);
    assert.ok(page.description.length >= 90 && page.description.length <= 155, `${page.path}: description of ${page.description.length}`);
    titles.add(page.title);
    descriptions.add(page.description);
    assert.equal(html(page).match(/<h1>/g).length, 1);
    assert.match(html(page), new RegExp(`<link rel="canonical" href="${origin}${page.path}">`));
  }
  assert.equal(titles.size, pages.length);
  assert.equal(descriptions.size, pages.length);
});

test('the pages, their languages and the site map agree', () => {
  const known = Object.values(paths).flatMap(Object.values);
  assert.deepEqual(new Set(['/', ...pages.map(({ path }) => path)]), new Set(known));
  for (const path of known) assert.ok(sitemap().includes(`<loc>${origin}${path}</loc>`), path);
  for (const [language, names] of Object.entries(linkNames)) for (const key of Object.keys(names)) assert.ok(paths[key][language], `${language} ${key}`);
});

test('the links of the pages lead somewhere', () => {
  const known = new Set(Object.values(paths).flatMap(Object.values));
  for (const page of pages) {
    for (const [, href] of html(page).matchAll(/<a [^>]*?href="([^"]+)"/g)) {
      const url = new URL(href.replaceAll('&amp;', '&'), origin);
      if (known.has(url.pathname)) continue;
      const route = parseRoute(url);
      assert.ok(url.pathname.startsWith('/arbre/exemple') && !route.unknown, `${page.path} → ${href}`);
    }
  }
});

test('no page takes the address of a screen of the application', () => {
  for (const { path } of pages) assert.ok(parseRoute(new URL(path, origin)).unknown, path);
});

/** Two lines of men going down from one couple; the last of the second one has the given sex. */
function family(up, down, sex) {
  const lines = [], people = [];
  let families = 0;
  const person = (id, sex) => people.push([id, sex, []]) && id;
  const link = (parent, child) => {
    const id = `@F${++families}@`;
    people.find(item => item[0] === parent)[2].push(`1 FAMS ${id}`);
    people.find(item => item[0] === child)[2].push(`1 FAMC ${id}`);
    lines.push(`0 ${id} FAM`, `1 HUSB ${parent}`, `1 CHIL ${child}`);
    return id;
  };
  person('@A0@', 'M');
  for (let index = 1; index <= up; index++) link(person(`@A${index}@`, 'M'), `@A${index - 1}@`);
  const top = `@A${up}@`;
  if (!down) people.find(item => item[0] === top)[1] = sex;
  let last = top;
  for (let index = 1; index <= down; index++) {
    const id = person(`@B${index}@`, index === down ? sex : 'M');
    if (last === top && up) {
      const id2 = lines.findLastIndex(line => line === `1 HUSB ${top}`);
      lines.splice(id2 + 1, 0, `1 CHIL ${id}`);
      people.find(item => item[0] === id)[2].push(`1 FAMC @F${up}@`);
    } else link(last, id);
    last = id;
  }
  const records = people.flatMap(([id, sex, rest]) => [`0 ${id} INDI`, `1 NAME ${id.slice(1, 3)} /X/`, `1 SEX ${sex}`, ...rest]);
  return { project: buildProject(parseGedcom(['0 HEAD', ...records, ...lines, '0 TRLR'].join('\n')).roots), a: '@A0@', b: last };
}

test('the French terms are those of the application', () => {
  for (const sex of ['M', 'F']) {
    for (let up = 0; up <= 5; up++) {
      for (let down = 0; down <= 5; down++) {
        // The application names the exact people in between: only compare when there are none to name.
        if (!up && !down || up > 1 && down > 1 && up !== down) continue;
        const { project, a, b } = family(up, down, sex);
        assert.equal(kinTerm('fr', up, down, sex), findRelationship(project, a, b).title, `${up}, ${down}, ${sex}`);
      }
    }
  }
});

test('the English and Spanish terms', () => {
  const cases = [
    [2, 2, 'M', 'first cousin', 'primo hermano'], [3, 3, 'F', 'second cousin', 'prima segunda'], [4, 4, 'M', 'third cousin', 'primo tercero'],
    [2, 3, 'M', 'first cousin once removed', 'sobrino segundo'], [3, 2, 'F', 'first cousin once removed', 'tía segunda'], [4, 2, 'M', 'first cousin twice removed', 'tío abuelo segundo'],
    [4, 3, 'M', 'second cousin once removed', 'tío tercero'], [3, 1, 'F', 'great-aunt', 'tía abuela'], [1, 3, 'M', 'great-nephew', 'sobrino nieto'],
    [2, 1, 'M', 'uncle', 'tío'], [1, 1, 'F', 'sister', 'hermana'], [3, 0, 'F', 'great-grandmother', 'bisabuela'], [0, 2, 'M', 'grandson', 'nieto'],
    [4, 0, 'M', 'great-great-grandfather', 'tatarabuelo'], [1, 0, 'F', 'mother', 'madre'], [0, 1, 'F', 'daughter', 'hija'],
  ];
  for (const [up, down, sex, english, spanish] of cases) {
    assert.equal(kinTerm('en', up, down, sex), english);
    assert.equal(kinTerm('es', up, down, sex), spanish);
  }
  for (const language of ['fr', 'en', 'es']) {
    for (let up = 0; up <= mostGenerations; up++) for (let down = 0; down <= mostGenerations; down++) {
      if (up || down) assert.doesNotMatch(kinTerm(language, up, down, 'F'), /undefined|^\s|\s$|\s\s/, `${language} ${up} ${down}`);
    }
  }
});

test('Republican dates convert both ways', () => {
  assert.deepEqual(toRepublican(Date.UTC(1798, 3, 1) / 864e5), { year: 6, month: 6, day: 12 });
  assert.equal(fromRepublican('12 germinal an VI'), '01/04/1798');
  assert.deepEqual(toRepublican(Date.UTC(1799, 10, 9) / 864e5), { year: 8, month: 1, day: 18 });
  assert.equal(toRepublican(Date.UTC(1792, 8, 21) / 864e5), null);
  assert.equal(toRepublican(lastRepublicanDay + 1), null);
  assert.deepEqual(toRepublican(lastRepublicanDay), { year: 14, month: 3, day: 10 });
  for (let day = republicanDay(1, 0, 1); day <= lastRepublicanDay; day++) {
    const { year, month, day: number } = toRepublican(day);
    assert.equal(republicanDay(year, month, number), day, roman(year));
  }
});

test('blank charts hold every ancestor once', () => {
  for (const kind of ['fan', 'tree']) {
    for (const generations of chartGenerations) {
      const drawing = blankChart(kind, generations, 'fr');
      assert.doesNotMatch(drawing, /NaN|undefined/);
      for (let number = 2; number < 2 ** generations; number++) assert.equal(drawing.split(`>${number}</text>`).length, 2, `${kind} ${generations}: ${number}`);
    }
  }
});
