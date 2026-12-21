const people = [
  ['André /Moreau/', 'M', '1928', '2005', 'Tours', 'Menuisier'],
  ['Lucie /Bernard/', 'F', '1931', '2014', 'Amboise', 'Institutrice'],
  ['Henri /Laurent/', 'M', '1930', '2009', 'Angers', 'Jardinier'],
  ['Jeanne /Petit/', 'F', '1934', '2018', 'Saumur', 'Couturière'],
  ['Philippe /Moreau/', 'M', '1958', '', 'Tours', 'Architecte'],
  ['Catherine /Laurent/', 'F', '1961', '', 'Angers', 'Bibliothécaire'],
  ['Mathieu /Moreau/', 'M', '1986', '', 'Tours', 'Photographe'],
  ['Élise /Moreau/', 'F', '1990', '', 'Tours', 'Illustratrice'],
  ['Thomas /Moreau/', 'M', '1994', '', 'Blois', 'Ingénieur'],
];

const individuals = people.map(([name, sex, birth, death, place, job], index) =>
  [`0 @I${index + 1}@ INDI`, `1 NAME ${name}`, `1 SEX ${sex}`, '1 BIRT',
    `2 DATE ${birth}`, `2 PLAC ${place}, France`, `1 OCCU ${job}`,
    ...(death ? ['1 DEAT', `2 DATE ${death}`] : [])].join('\n'));

export const demo = [
  '0 HEAD\n1 GEDC\n2 VERS 7.0',
  ...individuals,
  '0 @F1@ FAM\n1 HUSB @I1@\n1 WIFE @I2@\n1 MARR\n2 DATE 1954\n1 CHIL @I5@',
  '0 @F2@ FAM\n1 HUSB @I3@\n1 WIFE @I4@\n1 MARR\n2 DATE 1957\n1 CHIL @I6@',
  '0 @F3@ FAM\n1 HUSB @I5@\n1 WIFE @I6@\n1 MARR\n2 DATE 1984\n1 CHIL @I7@\n1 CHIL @I8@\n1 CHIL @I9@',
  '0 TRLR',
].join('\n');
