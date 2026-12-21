import { parseGedcom } from '../../src/gedcom.js';

const events = fields => Object.entries(fields).flatMap(([tag, date]) => [`1 ${tag}`, ...(date ? [`2 DATE ${date}`] : [])]);

/** tree({ A: ['Paul /Roy/', 'M', { BIRT: '1900' }] }, [[['A', 'B'], ['C'], { MARR: '1925' }]]) */
export function tree(people, families = []) {
  return parseGedcom([
    '0 HEAD',
    ...Object.entries(people).flatMap(([id, [name, sex, fields = {}]]) => [`0 @${id}@ INDI`, `1 NAME ${name}`, `1 SEX ${sex}`, ...events(fields)]),
    ...families.flatMap(([parents, children, fields = {}], index) => [
      `0 @F${index + 1}@ FAM`,
      ...parents.map((id, at) => `1 ${at ? 'WIFE' : 'HUSB'} @${id}@`), ...children.map(id => `1 CHIL @${id}@`), ...events(fields),
    ]),
    '0 TRLR',
  ].join('\n'));
}
