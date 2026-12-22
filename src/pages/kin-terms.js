// What the other person is to you, from the number of generations between each of you and the last common ancestor.
// up: from you to the ancestor (0: you are the ancestor); down: from the ancestor to the other person.

const pick = (sex, female, male) => sex === 'F' ? female : male;
const repeat = (word, count) => word.repeat(Math.max(0, count));
const englishOrdinal = number => `${number}${number % 100 > 10 && number % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][number % 10] ?? 'th'}`;

export const mostGenerations = 6;

function french(up, down, sex) {
  const word = (female, male) => pick(sex, female, male);
  const arriere = count => repeat('arrière-', count);
  const child = count => count === 1 ? word('fille', 'fils') : `${arriere(count - 2)}${word('petite-fille', 'petit-fils')}`;
  if (!down) return up === 1 ? word('mère', 'père') : `${arriere(up - 2)}${word('grand-mère', 'grand-père')}`;
  if (!up) return child(down);
  if (up === 1 && down === 1) return word('sœur', 'frère');
  if (up === 1) return down === 2 ? word('nièce', 'neveu') : `${arriere(down - 3)}${word('petite-nièce', 'petit-neveu')}`;
  if (down === 1) return up === 2 ? word('tante', 'oncle') : `${arriere(up - 3)}${word('grand-tante', 'grand-oncle')}`;
  const degree = Math.min(up, down);
  const cousin = sex => {
    const base = pick(sex, 'cousine', 'cousin');
    if (degree === 2) return `${base} ${pick(sex, 'germaine', 'germain')}`;
    return degree === 3 ? `${base} ${pick(sex, 'issue', 'issu')} de germain` : `${base} au ${degree - 1}e degré`;
  };
  if (up === down) return cousin(sex);
  if (down > up) return `${child(down - up)} d’un ${cousin('M')} ou d’une ${cousin('F')}`;
  const elders = ['de ton père ou de ta mère', 'd’un de tes grands-parents'][up - down - 1] ?? `d’un de tes ${arriere(up - down - 2)}grands-parents`;
  return `${cousin(sex)} ${elders}`;
}

const ordinals = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
const times = ['', 'once', 'twice', 'three times', 'four times'];
function english(up, down, sex) {
  const word = (female, male) => pick(sex, female, male);
  // Past what the page offers, a tree may go up many generations.
  const great = count => count > 4 ? `${count}× great-` : repeat('great-', count);
  if (!down) return up === 1 ? word('mother', 'father') : `${great(up - 2)}${word('grandmother', 'grandfather')}`;
  if (!up) return down === 1 ? word('daughter', 'son') : `${great(down - 2)}${word('granddaughter', 'grandson')}`;
  if (up === 1 && down === 1) return word('sister', 'brother');
  if (up === 1) return `${great(down - 2)}${word('niece', 'nephew')}`;
  if (down === 1) return `${great(up - 2)}${word('aunt', 'uncle')}`;
  const removed = Math.abs(up - down);
  return `${ordinals[Math.min(up, down) - 1] ?? englishOrdinal(Math.min(up, down) - 1)} cousin${removed ? ` ${times[removed] ?? `${removed} times`} removed` : ''}`;
}

const grados = ['', 'hermano', 'segundo', 'tercero', 'cuarto', 'quinto', 'sexto'];
const elders = ['', 'abuelo', 'bisabuelo', 'tatarabuelo'];
const youngers = ['', 'nieto', 'bisnieto', 'tataranieto'];
function spanish(up, down, sex) {
  const ending = text => sex === 'F' ? text.replace(/o\b/g, 'a') : text;
  if (!down) return up === 1 ? pick(sex, 'madre', 'padre') : up <= 4 ? ending(elders[up - 1]) : `${pick(sex, 'antepasada', 'antepasado')} de ${up}.ª generación`;
  if (!up) return down === 1 ? ending('hijo') : down <= 4 ? ending(youngers[down - 1]) : `descendiente de ${down}.ª generación`;
  if (up === 1 && down === 1) return ending('hermano');
  const degree = Math.min(up, down);
  const grado = number => grados[number] ?? `de ${number}.º grado`;
  if (up === down) return ending(`primo ${grado(degree - 1)}`);
  // An uncle or a nephew, then how far: "tío abuelo segundo" is a first cousin of a grandparent.
  const [who, line] = up > down ? ['tío', elders] : ['sobrino', youngers];
  const far = Math.abs(up - down);
  const base = far <= 4 ? [who, line[far - 1]].filter(Boolean).join(' ') : `${who} de ${far}.ª generación`;
  return ending([base, degree > 1 ? grado(degree) : ''].filter(Boolean).join(' '));
}

const terms = { fr: french, en: english, es: spanish };
export const kinTerm = (language, up, down, sex) => up || down ? terms[language](up, down, sex) : '';

/** Civil law counts both sides; canon law, used by old marriage dispensations, only the longer one. */
export const kinDegrees = (up, down) => ({ civil: up + down, canon: Math.max(up, down) });
