import assert from 'node:assert/strict';
import test from 'node:test';
import { ageText, readDate } from '../src/dates.js';

test('a complete date is one exact day, others are periods', () => {
  const day = readDate('05 JUN 1990');
  assert.deepEqual([day.day, day.month, day.year, day.exact, day.start === day.end], [5, 6, 1990, true, true]);
  const year = readDate('1990');
  assert.equal(year.exact, false);
  assert.equal(year.end - year.start, 364);
  assert.ok(readDate('ABT 1890').start < readDate('1887').start);
  assert.equal(readDate('BEF 1890').start, -Infinity);
  assert.equal(readDate('BET 1890 AND 1895').end, readDate('31 DEC 1895').end);
});

test('what cannot be placed in time is not guessed', () => {
  for (const value of ['', 'ABT', '31 FEB 1900', '@#DFRENCH R@ 3 VEND 5', 'au printemps', '45 B.C.']) assert.equal(readDate(value), null, value);
});

test('ages follow the birthday and stay vague with partial dates', () => {
  const birth = readDate('10 MAY 1950');
  assert.equal(ageText(birth, readDate('9 MAY 1980')), '29 ans');
  assert.equal(ageText(birth, readDate('10 MAY 1980')), '30 ans');
  assert.equal(ageText(birth, readDate('12 AUG 1950')), '3 mois');
  assert.equal(ageText(birth, readDate('1980')), 'vers 30 ans');
  assert.equal(ageText(birth, readDate('1 MAY 1950')), '');
});
