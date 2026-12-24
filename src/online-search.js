import { language, t } from './i18n.js';
import { readDate } from './dates.js';
import { eventField } from './events.js';
import { formatPlace } from './gedcom.js';
import { presumedLiving } from './key-dates.js';

// Links that search for a person on genealogy sites. Nothing leaves Rameau before a click on one of them.

const longLife = 90;
const about = 5;
const near = 2;

/** The addresses were checked on each site on 2026-12-23. The deaths and the press have none: they show in the profile (src/deaths.js, src/press.js). */
export const searchSites = {
  deaths: { name: t`Décès depuis 1970`, help: t`Fichier de l’INSEE pour la France, lu par le site matchID. Le résultat s’affiche dans la fiche. Gratuit.` },
  census: {
    name: t`Recensements 1836-1936`, help: t`Foyer, métier et commune, sur FranceArchives. Gratuit, mais pas encore complet.`,
    // Only the usual first name: a census rarely writes the others.
    address: ({ given, surname, town }) => ['https://francearchives.gouv.fr/basedenoms_recensement', {
      es_names: surname, es_forenames: given.trim().split(/\s+/)[0], es_locations: town,
    }],
    covers: ({ birth, death }) => !(birth && birth.from > 1936) && !(death && death.to < 1836) && !(birth && !death && birth.to + longLife < 1836),
  },
  press: { name: t`Presse ancienne`, help: t`Journaux numérisés par la BnF (Gallica), surtout avant 1950. Les articles s’affichent dans la fiche. Gratuit.` },
  geneanet: {
    name: 'Geneanet', help: t`Arbres et relevés, surtout en France. En partie gratuit.`,
    address({ given, surname, birth, death, town }) {
      const from = birth ? birth.from : death && death.from - longLife;
      const to = death ? death.to : birth && birth.to + longLife;
      return [`https://${language === 'fr' ? 'www' : language}.geneanet.org/fonds/individus/`, {
        go: 1, nom: surname, prenom: given, prenom_operateur: given && 'or', place__0__: town, type_periode: from && 'between', from, to,
      }];
    },
  },
  familysearch: {
    name: 'FamilySearch', help: t`Registres du monde entier. Demande un compte gratuit.`,
    // One event only: a record of baptism says nothing of the death, and would be left out.
    address({ given, surname, birth, death, birthPlace, deathPlace }) {
      const born = birth || birthPlace || !death && !deathPlace;
      const [event, period, place] = born ? ['birth', birth, birthPlace] : ['death', death, deathPlace];
      return ['https://www.familysearch.org/search/record/results', {
        'q.givenName': given, 'q.surname': surname, [`q.${event}LikePlace`]: place,
        [`q.${event}LikeDate.from`]: period?.from, [`q.${event}LikeDate.to`]: period?.to,
      }];
    },
  },
  ancestry: {
    name: 'Ancestry', help: t`Arbres et archives. Demande un abonnement pour tout voir.`,
    address({ given, surname, birth, death, birthPlace, deathPlace }) {
      const word = text => text.replaceAll('_', ' ');
      const event = (period, place) => period || place ? `${period?.year ?? ''}${place && `_${word(place)}`}` : '';
      return [`https://www.ancestry.${language === 'fr' ? 'fr' : 'com'}/search/`, {
        name: `${word(given)}_${word(surname)}`, birth: event(birth, birthPlace), death: event(death, deathPlace),
      }];
    },
  },
};

/** "73000 Chambéry (73), Savoie" → "Chambéry, Savoie": the sites do not know the codes. */
const readPlace = place => place.replace(/\([^)]*\)/g, '').split(',')
  .map(part => part.replace(/(?<![\p{L}\d])\d{2,5}(?![\p{L}\d])/gu, '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(', ');

/** The first of these events with a date gives the years, the first with a place gives the place. */
export function lifeEvent(project, person, tags) {
  const nodes = tags.flatMap(tag => person.node.children.filter(node => node.tag === tag));
  const date = nodes.map(node => readDate(eventField(node, 'DATE'))).find(found => found && Number.isFinite(found.start) && Number.isFinite(found.end));
  const place = nodes.map(node => readPlace(formatPlace(eventField(node, 'PLAC'), project.placesReversed))).find(Boolean) ?? '';
  const margin = date?.about ? about : near;
  return { period: date && { year: date.year, about: date.about, from: date.year - margin, to: date.year + margin }, place };
}

/**
 * Who can be searched for: 'yes', 'living' for someone who may be alive, or 'unnamed' without a surname.
 */
export function searchable(person, year = new Date().getFullYear()) {
  if (presumedLiving(person, year)) return 'living';
  return person.surname.trim() ? 'yes' : 'unnamed';
}

/** The links for a person, one for each chosen site: [{ site, name, url }]. */
export function searchLinks(project, person, chosen) {
  const born = lifeEvent(project, person, ['BIRT', 'CHR', 'BAPM']);
  const died = lifeEvent(project, person, ['DEAT', 'BURI', 'CREM']);
  const known = {
    given: person.given, surname: person.surname, birth: born.period, death: died.period,
    birthPlace: born.place, deathPlace: died.place, town: (born.place || died.place).split(', ')[0],
  };
  return Object.keys(searchSites).filter(site => chosen.includes(site) && searchSites[site].address && (searchSites[site].covers?.(known) ?? true)).map(site => {
    const [base, params] = searchSites[site].address(known);
    return { site, name: searchSites[site].name, url: `${base}?${new URLSearchParams(Object.entries(params).filter(([, value]) => value))}` };
  });
}
