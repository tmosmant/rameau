import { language, ofName, ordinal, t, tn } from './i18n.js';
import { bloodWords, contractedWords, inLawWords, spouseWords } from './kin-words.js';
import { familyOverview } from './kinship.js';

// How two people of the tree are related, by blood first, then by marriage.

const gendered = (sex, female, male, other) => sex === 'F' ? female : sex === 'M' ? male : other;
const parentFamilies = (project, id) => [...project.people.get(id).families].filter(family => family.children.has(id));

const contracted = phrase => language !== 'fr' ? contractedWords(phrase) : /^le /.test(phrase) ? `du ${phrase.slice(3)}` : `de ${phrase}`;

/**
 * Every ancestor of a person with the shortest way up: id -> { depth, child }.
 * A family without recorded parents still ties siblings together: it stands for them.
 */
function ancestry(project, id) {
  const found = new Map([[id, { depth: 0, children: new Map() }]]);
  let level = [id];
  for (let depth = 1; level.length; depth++) {
    const next = [];
    for (const current of level) {
      if (!project.people.has(current)) continue;
      for (const family of parentFamilies(project, current)) {
        for (const parent of family.parents.size ? family.parents : [`family:${family.id}`]) {
          let entry = found.get(parent);
          if (!entry) {
            found.set(parent, entry = { depth, children: new Map() });
            next.push(parent);
          }
          if (!entry.children.has(current)) entry.children.set(current, depth);
        }
      }
    }
    level = next;
  }
  return found;
}

// From an ancestor's child down to the person, following the shortest way.
function descent(map, child) {
  const path = [child];
  for (let entry = map.get(child); entry.depth > 0; entry = map.get(path.at(-1))) {
    path.push([...entry.children].reduce((best, item) => item[1] < best[1] ? item : best)[0]);
  }
  return path;
}

/** Blood links, nearest first: { ancestors, up, down, sideA, sideB } where the sides go down from the ancestors. */
export function bloodLinks(project, a, b) {
  const [fromA, fromB] = [ancestry(project, a), ancestry(project, b)];
  const groups = new Map();
  for (const [ancestor, entryA] of fromA) {
    const entryB = fromB.get(ancestor);
    if (!entryB) continue;
    if (ancestor === a || ancestor === b) {
      const map = ancestor === a ? fromB : fromA;
      const entry = map.get(ancestor);
      const child = [...entry.children].reduce((best, item) => item[1] < best[1] ? item : best)[0];
      const path = descent(map, child);
      groups.set(ancestor, {
        ancestors: [ancestor], up: entryA.depth, down: entryB.depth,
        sideA: ancestor === b ? path : [], sideB: ancestor === a ? path : [],
      });
      continue;
    }
    let best = null;
    for (const [childA, up] of entryA.children) {
      for (const [childB, down] of entryB.children) {
        if (childA === childB || best && best.up + best.down <= up + down) continue;
        const [sideA, sideB] = [descent(fromA, childA), descent(fromB, childB)];
        // Lines that meet again lower down only repeat a nearer link.
        if (sideA.some(id => sideB.includes(id))) continue;
        best = { ancestors: [ancestor], up, down, sideA, sideB };
      }
    }
    if (!best) continue;
    const key = `${best.sideA[0]} ${best.sideB[0]}`;
    const couple = groups.get(key);
    if (couple) couple.ancestors.push(ancestor);
    else groups.set(key, best);
  }
  const links = [...groups.values()].sort((x, y) => x.up + x.down - y.up - y.down || Math.abs(x.up - x.down) - Math.abs(y.up - y.down));
  for (const link of links) {
    link.ancestors = link.ancestors.map(id => id.startsWith('family:') ? null : id);
    // Half siblings: one shared parent, and no family that holds them both.
    link.half = Boolean(link.up && link.down) && link.ancestors.length === 1 &&
      !parentFamilies(project, link.sideA[0]).some(family => family.children.has(link.sideB[0]));
  }
  return links;
}

const greats = count => 'arrière-'.repeat(count);
const the = (word, sex) => /^[aeiouyéèêh]/.test(word) ? `l’${word}` : `${gendered(sex, 'la', 'le', 'le')} ${word}`;

// What the person at the end of a blood link is to its start: { title: 'cousin germain', phrase: 'le cousin germain' },
// the phrase being ready for "de Marie" to follow.
function bloodTerm(project, { up, down, sideA, sideB, half }, b) {
  const { sex } = project.people.get(b);
  if (language !== 'fr') return bloodWords({ up, down, half }, sex);
  const word = (female, male, other) => gendered(sex, female, male, other);
  const direct = title => ({ title, phrase: the(title, sex) });
  if (!down) {
    if (up === 1) return direct(word('mère', 'père', 'parent'));
    if (up <= 5) return direct(greats(up - 2) + word('grand-mère', 'grand-père', 'grand-parent'));
    return { title: `ancêtre à la ${up}e génération`, phrase: `l’ancêtre à la ${up}e génération` };
  }
  if (!up) {
    if (down === 1) return direct(word('fille', 'fils', 'enfant'));
    if (down <= 5) return direct(greats(down - 2) + word('petite-fille', 'petit-fils', 'petit-enfant'));
    return { title: `descendant${word('e', '', 'e')} à la ${down}e génération`, phrase: `${word('la descendante', 'le descendant', 'le descendant')} à la ${down}e génération` };
  }
  const either = (female, male) => sex === 'F' || sex === 'M' ? direct(word(female, male))
    : { title: `${male} ou ${female}`, phrase: `${the(male, 'M')} ou ${the(female, 'F')}` };
  if (up === 1 && down === 1) return half ? either('demi-sœur', 'demi-frère') : either('sœur', 'frère');
  if (up === 1) {
    const great = greats(Math.max(0, down - 3));
    return down === 2 ? either('nièce', 'neveu') : either(`${great}petite-nièce`, `${great}petit-neveu`);
  }
  if (down === 1) {
    const great = greats(Math.max(0, up - 3));
    return up === 2 ? either('tante', 'oncle') : either(`${great}grand-tante`, `${great}grand-oncle`);
  }
  const cousin = (degree, who) => {
    const base = gendered(who, 'cousine', 'cousin', 'cousin(e)');
    return degree === 2 ? `${base} ${gendered(who, 'germaine', 'germain', 'germain(e)')}`
      : degree === 3 ? `${base} ${gendered(who, 'issue', 'issu', 'issu(e)')} de germain`
        // Académie française: past "issus de germains", cousins are counted by generation.
        : `${base} au ${degree - 1}e degré`;
  };
  const degree = Math.min(up, down);
  if (up === down) return direct(cousin(degree, sex));
  if (down > up) {
    // B comes down from a cousin of A.
    const through = project.people.get(sideB[up - 1]).sex;
    const descendant = bloodTerm(project, { up: 0, down: down - up }, b);
    const named = cousin(degree, through);
    return { title: `${descendant.title} d’${gendered(through, 'une', 'un', 'un(e)')} ${named}`, phrase: `${descendant.phrase} ${contracted(the(named, through))}` };
  }
  // B is a cousin of an ancestor of A.
  const ancestor = sideA[down - 1];
  const elder = bloodTerm(project, { up: up - down, down: 0 }, ancestor);
  return { title: `${cousin(degree, sex)} ${contracted(elder.phrase)}`, phrase: `${the(cousin(degree, sex), sex)} ${contracted(elder.phrase)}` };
}

// How a cousinship can be checked by hand: other usual names, the siblings it starts from, the count of generations.
function bloodDetails(project, link, a, b) {
  const { up, down, sideA, sideB, half } = link;
  if (!up || !down) return [];
  const details = [];
  const { sex } = project.people.get(b);
  if (language === 'fr' && up === down && up === 3) details.push(`On dit aussi « ${gendered(sex, 'petite-cousine', 'petit-cousin', 'petits-cousins')} ».`);
  if (language === 'fr' && up === down && up === 4) details.push(`On dit aussi « ${gendered(sex, 'cousine issue', 'cousin issu', 'cousins issus')} d’issus de germains ».`);
  if (up > 1 && down > 1) {
    const [first, second] = [[sideB[0], b, down], [sideA[0], a, up]].map(([id, person, depth]) => {
      const { name, sex: own } = project.people.get(id);
      const role = bloodTerm(project, { up: depth - 1, down: 0 }, id).title;
      return { own, text: `${name} (${role} ${ofName(project.people.get(person).name)})` };
    });
    const [f, g] = [first.own, second.own];
    const siblings = f === 'F' && g === 'F' ? half ? t`demi-sœurs` : t`sœurs` : f === 'M' && g === 'M' ? half ? t`demi-frères` : t`frères`
      : 'FM'.includes(f || '?') && 'FM'.includes(g || '?') ? half ? t`demi-frère et demi-sœur` : t`frère et sœur` : t`de la même fratrie`;
    details.push(t`${first.text} et ${second.text} : ${siblings}.`);
  }
  details.push(tn(down, '{n} génération d’un côté, {0} de l’autre : {1} degré de parenté en droit civil.',
    '{n} générations d’un côté, {0} de l’autre : {1} degré de parenté en droit civil.', up, ordinal(up + down)));
  return details;
}

const married = family => family.node.children.some(node => node.tag === 'MARR');
const divorced = family => family.node.children.some(node => ['DIV', 'ANUL'].includes(node.tag) &&
  (node.value.trim() || node.children.some(child => child.value.trim())));

function spouses(project, id) {
  return familyOverview(project, id).unions.flatMap(({ family, partners }) => partners.map(partner => ({ id: partner, family })));
}

function spouseTerm(project, family, id) {
  const { sex } = project.people.get(id);
  if (language !== 'fr') return spouseWords(married(family), divorced(family), sex);
  const word = married(family) ? gendered(sex, 'épouse', 'époux', 'époux ou épouse') : 'partenaire';
  const title = divorced(family) ? `ex-${word}` : word;
  return { title, phrase: /^[ée]/.test(title) ? `l’${title}` : the(title, sex) };
}

// Usual names of the closest relations by marriage.
function inLawTerm(project, kind, link, b) {
  const { sex } = project.people.get(b);
  const at = `${link.up},${link.down}`;
  const named = title => ({ title, phrase: the(title, sex) });
  if (sex !== 'F' && sex !== 'M') return null;
  if (language !== 'fr') return inLawWords(kind, at, sex);
  if (at === '1,1' && kind !== 'both') return named(gendered(sex, 'belle-sœur', 'beau-frère'));
  if (at === '1,0') return kind === 'both' ? null : named(gendered(sex, 'belle-mère', 'beau-père'));
  if (at === '0,1') return kind === 'relativeSpouse' ? named(gendered(sex, 'belle-fille', 'gendre'))
    : kind === 'spouseRelative' ? named(gendered(sex, 'belle-fille', 'beau-fils')) : null;
  if (at === '2,1' && kind === 'relativeSpouse') return { title: gendered(sex, 'tante par alliance', 'oncle par alliance'), phrase: gendered(sex, 'la tante par alliance', 'l’oncle par alliance') };
  if (at === '1,2' && kind === 'relativeSpouse') return { title: gendered(sex, 'nièce par alliance', 'neveu par alliance'), phrase: gendered(sex, 'la nièce par alliance', 'le neveu par alliance') };
  return null;
}

// Shortest chain of parent, child and couple links between two people.
function shortestPath(project, a, b) {
  const from = new Map([[a, null]]);
  let level = [a];
  while (level.length && !from.has(b)) {
    const next = [];
    for (const id of level) {
      for (const family of project.people.get(id).families) {
        for (const other of [...family.parents, ...family.children]) {
          // Siblings are reached through their parents, unless none is recorded.
          if (from.has(other) || family.children.has(id) && family.children.has(other) && family.parents.size) continue;
          from.set(other, id);
          next.push(other);
        }
      }
    }
    level = next;
  }
  if (!from.has(b)) return null;
  const path = [];
  for (let id = b; id !== null; id = from.get(id)) path.unshift(id);
  return path;
}

// Names each step of a chain: what the next person is to the one before.
function chainSteps(project, path) {
  return path.map((id, index) => {
    if (!index) return { id, role: '' };
    const previous = path[index - 1];
    const { sex } = project.people.get(id);
    const { origins, unions } = familyOverview(project, previous);
    const union = unions.find(item => item.partners.includes(id));
    if (union) return { id, role: spouseTerm(project, union.family, id).title };
    if (unions.some(item => item.children.includes(id))) return { id, role: gendered(sex, t`fille`, t`fils`, t`enfant`) };
    if (origins.some(item => item.parents.includes(id))) return { id, role: gendered(sex, t`mère`, t`père`, t`parent`) };
    return { id, role: gendered(sex, t`sœur`, t`frère`, t`frère ou sœur`) };
  });
}

const bloodPath = ({ sideA, sideB, ancestors, up, down }, a, b) => up === 0 ? [a, ...sideB] : down === 0 ? [...[...sideA].reverse(), b]
  : [...[...sideA].reverse(), ...(ancestors[0] ? [ancestors[0]] : []), ...sideB];

/**
 * What b is to a. Returns null when nothing links them, otherwise
 * { type: 'same' | 'blood' | 'marriage' | 'chain', title, sentence, link?, details?, others, steps, people }.
 */
export function findRelationship(project, a, b) {
  if (a === b) return { type: 'same', title: t`la même personne`, sentence: t`C’est la même personne.`, others: [], steps: [], people: [a] };
  const [nameA, nameB] = [a, b].map(id => project.people.get(id).name);
  const say = phrase => t`${nameB} est ${phrase} ${ofName(nameA)}.`;
  const links = bloodLinks(project, a, b);
  const couple = spouses(project, a).find(item => item.id === b);
  if (links.length) {
    const [link, ...rest] = links;
    const term = bloodTerm(project, link, b);
    const others = rest.slice(0, 3).map(item => ({ title: bloodTerm(project, item, b).title, ancestors: item.ancestors.filter(Boolean) }));
    if (couple) others.unshift({ title: spouseTerm(project, couple.family, b).title, ancestors: [] });
    return {
      type: 'blood', title: term.title, sentence: say(term.phrase), link, others, details: bloodDetails(project, link, a, b),
      steps: [], people: [...new Set([...bloodPath(link, a, b), ...link.ancestors.filter(Boolean)])],
    };
  }
  const marriage = (term, path) => ({ type: 'marriage', title: term.title, sentence: say(term.phrase), others: [], steps: chainSteps(project, path), people: path });
  if (couple) return marriage(spouseTerm(project, couple.family, b), [a, b]);

  // One marriage on either side, or one on each: keep the shortest.
  const near = (id, own) => [...own.map(item => ({ ...item, spouse: true })), { id, spouse: false }];
  let best = null;
  for (const start of near(a, spouses(project, a))) {
    for (const end of near(b, spouses(project, b))) {
      if (!start.spouse && !end.spouse) continue;
      const [link] = start.id === end.id ? [null] : bloodLinks(project, start.id, end.id);
      if (!link && start.id !== end.id) continue;
      const cost = (link ? link.up + link.down : 0) + (start.spouse ? 1.5 : 0) + (end.spouse ? 1.5 : 0);
      if (!best || cost < best.cost) best = { cost, start, end, link };
    }
  }
  if (best) {
    const { start, end, link } = best;
    const path = [...new Set([a, ...(link ? bloodPath(link, start.id, end.id) : [start.id]), b])];
    const kind = start.spouse && end.spouse ? 'both' : start.spouse ? 'spouseRelative' : 'relativeSpouse';
    const usual = link && inLawTerm(project, kind, link, b);
    // Spell the relation out from b back to a: "l’époux de la sœur de l’épouse".
    const parts = [];
    if (end.spouse) parts.push(spouseTerm(project, end.family, b));
    if (link) parts.push(bloodTerm(project, link, end.id));
    if (start.spouse) parts.push(spouseTerm(project, start.family, start.id));
    const phrase = parts.map((part, index) => index ? contracted(part.phrase) : part.phrase).join(' ');
    const spelled = { title: phrase.replace(/^(?:l’|le |la |el |the )/, ''), phrase };
    const result = marriage(usual ?? spelled, path);
    if (usual) result.detail = `${phrase[0].toUpperCase()}${phrase.slice(1)} ${ofName(nameA)}.`;
    return result;
  }
  const path = shortestPath(project, a, b);
  return path && {
    type: 'chain', title: t`liés par plusieurs alliances`, sentence: t`${nameA} et ${nameB} sont reliés par plusieurs mariages.`,
    others: [], steps: chainSteps(project, path), people: path,
  };
}
