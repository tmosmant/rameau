import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { parseAst } from 'vite';
import english from '../src/lang/en.js';
import spanish from '../src/lang/es.js';

const read = (folder, visit) => {
  for (const name of readdirSync(new URL(folder, import.meta.url)).filter(item => item.endsWith('.js'))) {
    const walk = node => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node.type === 'string') visit(node, name);
      Object.values(node).forEach(walk);
    };
    walk(parseAst(readFileSync(new URL(folder + name, import.meta.url), 'utf8')).body);
  }
};
const keyOf = template => template.quasis.map(part => part.value.cooked).reduce((text, part, index) => `${text}{${index - 1}}${part}`);

/** Every French text to translate: key → whether it depends on a count. */
function texts() {
  const found = new Map();
  read('../src/', (node, file) => {
    if (node.type === 'TaggedTemplateExpression' && node.tag.name === 't') found.set(keyOf(node.quasi), false);
    if (node.type === 'CallExpression' && node.callee.name === 'tn' && file !== 'i18n.js') {
      assert.ok(node.arguments.slice(1, 3).every(item => item.type === 'Literal'), `${file}: tn needs its texts written in place`);
      found.set(node.arguments[1].value, true);
    }
  });
  // The errors of the server, translated by the browser.
  const add = node => {
    if (node?.type === 'Literal' && typeof node.value === 'string') found.set(node.value, false);
    if (node?.type === 'TemplateLiteral') found.set(keyOf(node), false);
    if (node?.type === 'ConditionalExpression' || node?.type === 'LogicalExpression') [node.consequent, node.alternate, node.right].forEach(add);
  };
  read('../worker/', (node, file) => {
    if (node.type === 'NewExpression' && node.callee.name === 'HttpError') add(node.arguments[1]);
    if (node.type === 'Property' && ['message', 'error'].includes(node.key.name) && file !== 'backups.js') add(node.value);
  });
  return found;
}

for (const [name, words] of Object.entries({ English: english, Spanish: spanish })) {
  test(`every text has its ${name} translation`, () => {
    const found = texts();
    const placeholders = text => [...new Set(text.match(/\{\w+\}/g))].sort().join();
    assert.deepEqual([...found.keys()].filter(key => !Object.hasOwn(words, key)), [], 'missing');
    assert.deepEqual(Object.keys(words).filter(key => !found.has(key)), [], 'no longer used');
    for (const [key, counted] of found) {
      assert.equal(Array.isArray(words[key]), counted, key);
      for (const text of [words[key]].flat()) {
        assert.equal(placeholders(text), placeholders(key), key);
        // Texts go into HTML, attributes included.
        assert.doesNotMatch(text.replace(/<\/?strong>/g, ''), /["&<>]/, key);
      }
    }
  });
}
