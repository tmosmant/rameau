import { language } from './i18n.js';
import { kinTerm } from './pages/kin-terms.js';

// Names of relations in English and Spanish. French, whose cousins need a grammar of their own, is in relationship.js.

const relations = {
  en: {
    wife: ['wife', 'husband', 'spouse'], partner: ['partner', 'partner', 'partner'], former: word => `ex-${word}`,
    siblingInLaw: ['sister-in-law', 'brother-in-law'], parentInLaw: ['mother-in-law', 'father-in-law'], stepParent: ['stepmother', 'stepfather'],
    childInLaw: ['daughter-in-law', 'son-in-law'], stepChild: ['stepdaughter', 'stepson'],
    uncleByMarriage: ['aunt by marriage', 'uncle by marriage'], nephewByMarriage: ['niece by marriage', 'nephew by marriage'],
  },
  es: {
    wife: ['esposa', 'esposo', 'cónyuge'], partner: ['pareja', 'pareja', 'pareja'], former: word => `ex${word}`,
    siblingInLaw: ['cuñada', 'cuñado'], parentInLaw: ['suegra', 'suegro'], stepParent: ['madrastra', 'padrastro'],
    childInLaw: ['nuera', 'yerno'], stepChild: ['hijastra', 'hijastro'],
    uncleByMarriage: ['tía política', 'tío político'], nephewByMarriage: ['sobrina política', 'sobrino político'],
  },
}[language];

/** { title: 'grandmother', phrase: 'the grandmother' }: the phrase is ready for "of Mary" to follow. */
export const named = (title, sex) => ({ title, phrase: language === 'en' ? `the ${title}` : `${sex === 'F' || title.endsWith('pareja') ? 'la' : 'el'} ${title}` });

const pick = (words, sex) => words[sex === 'F' ? 0 : sex === 'M' ? 1 : 2] ?? words[1];

export function bloodWords({ up, down, half }, sex) {
  if (up === 1 && down === 1 && half) {
    const words = language === 'en' ? ['half-sister', 'half-brother', 'half-brother or half-sister'] : ['media hermana', 'medio hermano', 'medio hermano o media hermana'];
    return named(pick(words, sex), sex);
  }
  if (sex === 'F' || sex === 'M') return named(kinTerm(language, up, down, sex), sex);
  const [male, female] = ['M', 'F'].map(either => kinTerm(language, up, down, either));
  return named(male === female ? male : `${male} ${language === 'en' ? 'or' : 'o'} ${female}`, sex);
}

export function spouseWords(isMarried, isDivorced, sex) {
  const word = pick(relations[isMarried ? 'wife' : 'partner'], sex);
  return named(isDivorced ? relations.former(word) : word, sex);
}

/** at: "up,down" of the blood link; kind: which side the wedding is on (see findRelationship). */
export function inLawWords(kind, at, sex) {
  const relation = {
    '1,1': kind !== 'both' && 'siblingInLaw',
    '1,0': { spouseRelative: 'parentInLaw', relativeSpouse: 'stepParent' }[kind],
    '0,1': { spouseRelative: 'stepChild', relativeSpouse: 'childInLaw' }[kind],
    '2,1': kind === 'relativeSpouse' && 'uncleByMarriage',
    '1,2': kind === 'relativeSpouse' && 'nephewByMarriage',
  }[at];
  return relation ? named(pick(relations[relation], sex), sex) : null;
}

/** "of the brother", "del hermano". */
export const contractedWords = phrase => language === 'en' ? `of ${phrase}` : phrase.startsWith('el ') ? `del ${phrase.slice(3)}` : `de ${phrase}`;
