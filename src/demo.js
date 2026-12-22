import { t } from './i18n.js';

const people = [
  ['André /Moreau/', 'M', '12 MAR 1928', '4 NOV 2005', 'Tours', t`Menuisier`],
  ['Lucie /Bernard/', 'F', '27 DEC 1931', '18 JAN 2014', 'Amboise', t`Institutrice`],
  ['Henri /Laurent/', 'M', '8 JUL 1930', '22 FEB 2009', 'Angers', t`Jardinier`],
  ['Jeanne /Petit/', 'F', '3 OCT 1934', '30 AUG 2018', 'Saumur', t`Couturière`],
  ['Philippe /Moreau/', 'M', '19 JAN 1958', '', 'Tours', t`Architecte`],
  ['Catherine /Laurent/', 'F', '6 JUN 1961', '', 'Angers', t`Bibliothécaire`],
  ['Mathieu /Moreau/', 'M', '24 APR 1986', '', 'Tours', t`Photographe`],
  ['Élise /Moreau/', 'F', '11 SEP 1990', '', 'Tours', t`Illustratrice`],
  ['Thomas /Moreau/', 'M', '2 DEC 1994', '', 'Blois', t`Ingénieur`],
];

const individuals = people.map(([name, sex, birth, death, place, job], index) =>
  [`0 @I${index + 1}@ INDI`, `1 NAME ${name}`, `1 SEX ${sex}`, '1 BIRT',
    `2 DATE ${birth}`, `2 PLAC ${place}, France`, `1 OCCU ${job}`,
    ...(death ? ['1 DEAT', `2 DATE ${death}`] : [])].join('\n'));

export const demo = [
  '0 HEAD\n1 GEDC\n2 VERS 7.0',
  ...individuals,
  '0 @F1@ FAM\n1 HUSB @I1@\n1 WIFE @I2@\n1 MARR\n2 DATE 17 JUL 1954\n1 CHIL @I5@',
  '0 @F2@ FAM\n1 HUSB @I3@\n1 WIFE @I4@\n1 MARR\n2 DATE 28 SEP 1957\n1 CHIL @I6@',
  '0 @F3@ FAM\n1 HUSB @I5@\n1 WIFE @I6@\n1 MARR\n2 DATE 23 JUN 1984\n1 CHIL @I7@\n1 CHIL @I8@\n1 CHIL @I9@',
  '0 TRLR',
].join('\n');
