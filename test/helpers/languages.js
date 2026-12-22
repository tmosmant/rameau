import assert from 'node:assert/strict';
import test from 'node:test';
import { setLanguage } from '../../src/i18n.js';

/** The texts are written as the modules load: a test file speaks one language. */
export async function speak(language) {
  setLanguage(language, (await import(`../../src/lang/${language}.js`)).default);
  const [form, gedcom, relationship, checks, i18n] = await Promise.all(
    ['person-form', 'gedcom', 'relationship', 'tree-checks', 'i18n'].map(name => import(`../../src/${name}.js`)));
  return { ...form, ...gedcom, ...relationship, ...checks, ...i18n };
}

/** cases: [typed, GEDCOM, shown in the editor]. */
export function testDates({ parseDateInput, dateInputText }, cases) {
  test('dates are typed and shown in the language', () => {
    for (const [typed, value, text] of cases) {
      assert.equal(parseDateInput(typed).value, value, typed);
      if (text) assert.equal(dateInputText(value), text);
      assert.equal(parseDateInput(dateInputText(value)).value, value, `${typed}, read again from ${dateInputText(value)}`);
    }
  });
}
