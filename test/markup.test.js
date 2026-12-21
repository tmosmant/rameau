import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

test('no style attribute is written in the HTML: the Content-Security-Policy would ignore it', () => {
  const folder = new URL('../src/', import.meta.url);
  for (const file of readdirSync(folder).filter(name => name.endsWith('.js'))) {
    assert.doesNotMatch(readFileSync(new URL(file, folder), 'utf8'), /\sstyle="/, file);
  }
});
