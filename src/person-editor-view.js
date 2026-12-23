import { listText, t } from './i18n.js';
import { reportError } from './error-report.js';
import { applyFamilyChange, couplesOfParent, relativePrefill, startDraft } from './family-draft.js';
import { familyOverview, planLink } from './kinship.js';
import { marriageKind } from './events.js';
import { describeDateInput, fieldKinds, itemIsEmpty, itemKinds, kindsFor, newItem, newNote, newSource, newUnion, readPersonForm } from './person-form.js';

const sexes = [['F', t`Femme`], ['M', t`Homme`], ['X', t`Autre`], ['U', t`Inconnu`]];
const lifeOrder = ['BIRT', 'CHR', 'BAPM', 'CONF', 'FCOM', 'GRAD', 'ORDN', 'NATU', 'EMIG', 'IMMI', 'CENS', 'RETI', 'WILL', 'DEAT', 'BURI', 'CREM', 'PROB', 'EVEN'];
const factOrder = ['OCCU', 'RESI', 'EDUC', 'TITL', 'RELI', 'NATI', 'DSCR'];
const unionOrder = ['ENGA', 'MARB', 'MARC', 'MARR', 'DIVF', 'DIV', 'ANUL', 'EVEN'];
const suggestPools = { date: 'date', place: 'place', person: 'person' };

/**
 * The person editor: identity, life events, family, facts, notes and every other
 * field of the record, grouped in sections. Saving is delegated to onSave(form, initial).
 */
export function createPersonEditor(dialog, { icon, html, onSave, onClose, onSection = () => {}, lifespan = () => '', findPeople, showPortrait = () => {} }) {
  const $ = selector => dialog.querySelector(selector);
  const body = $('.editor-body');
  const tabs = $('.editor-tabs');
  let state = null;

  const allItems = () => [...state.form.items, ...state.form.unions.flatMap(union => union.items)];
  const findItem = uid => allItems().find(item => item.uid === uid);
  const extraLists = () => [state.form.extras, ...state.form.unions.map(union => union.extras), ...allItems().map(item => item.extras)];
  const flatten = extras => extras.flatMap(extra => [extra, ...flatten(extra.children)]);
  const findExtra = uid => flatten(extraLists().flat()).find(extra => extra.uid === uid);
  const findSource = uid => allItems().flatMap(item => item.sources).find(source => source.uid === uid);
  const findNote = uid => [...state.form.notes, ...state.form.unions.flatMap(union => union.notes)].find(note => note.uid === uid);
  const dirty = () => JSON.stringify(state.form) !== state.snapshot || relativeTyped();
  const fullName = () => [state.form.name.given, state.form.name.surname, state.form.name.suffix].map(part => part.trim()).filter(Boolean).join(' ');

  function attributes(input) {
    return Object.entries(input).filter(([, value]) => value !== undefined && value !== false)
      .map(([key, value]) => value === true ? key : `${key}="${html(value)}"`).join(' ');
  }

  function textField({ label, value, attrs, wide, multiline, hint = '', className = '' }) {
    const id = attrs.id;
    const control = multiline
      ? `<textarea ${attributes(attrs)} rows="${Math.min(8, Math.max(3, value.split('\n').length + 1))}">${html(value)}</textarea>`
      : `<input ${attributes({ ...attrs, value, autocomplete: 'off', spellcheck: attrs['data-suggest'] === 'date' ? 'false' : undefined })}>`;
    return `<div class="field${wide ? ' field-wide' : ''} ${className}"><label for="${html(id)}">${html(label)}</label>${control}${hint}</div>`;
  }

  function dateReading(value) {
    const reading = describeDateInput(value);
    const same = reading.text.toLocaleLowerCase('fr') === value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');
    return same && !reading.error ? { text: '' } : reading;
  }

  function dateHint(id, value) {
    const { text, error, warning } = dateReading(value);
    return `<small class="field-hint${error ? ' is-error' : warning ? ' is-warning' : ''}" id="${html(id)}-hint" aria-live="polite">${html(text)}</small>`;
  }

  function fieldLabel(item, tag) {
    if (tag === 'TYPE' && item.tag === 'MARR') return t`Type de mariage`;
    if (tag === 'AGNC' && item.tag !== 'DEAT') return t`Organisme responsable`;
    if (tag === 'DATE' && item.tag === 'RESI') return t`Date ou période`;
    return fieldKinds[tag].label;
  }

  function itemField(item, tag) {
    const spec = fieldKinds[tag];
    const id = `field-${item.uid}-${tag}`;
    const value = item.fields[tag] ?? '';
    const attrs = {
      id, 'data-item': item.uid, 'data-field': tag, placeholder: tag === 'TYPE' && item.tag === 'MARR' ? t`Civil, religieux…` : spec.placeholder,
      'data-suggest': suggestPools[spec.kind], 'aria-describedby': spec.kind === 'date' ? `${id}-hint` : undefined,
      inputmode: spec.kind === 'time' ? 'numeric' : undefined,
    };
    return textField({
      label: fieldLabel(item, tag), value, attrs, multiline: spec.kind === 'text',
      wide: spec.kind === 'text' || tag === 'TYPE' && item.tag === 'EVEN', className: `field-${spec.kind || 'plain'}`,
      hint: spec.kind === 'date' ? dateHint(id, value) : '',
    });
  }

  const isArmed = (kind, uid) => state.armed === `${kind}:${uid}`;

  function removeButton(kind, uid, label) {
    const armed = isArmed(kind, uid);
    return `<button type="button" class="editor-remove${armed ? ' armed' : ''}" data-remove="${kind}" data-uid="${html(uid)}"
      aria-label="${html(armed ? t`Confirmer : supprimer ${label}` : t`Supprimer ${label}`)}" title="${html(armed ? t`Cliquer encore pour supprimer` : t`Supprimer ${label}`)}">
      ${icon('trash-2')}${armed ? `<span>${t`Supprimer ?`}</span>` : ''}</button>`;
  }

  function extraRow(extra) {
    const id = `extra-${extra.uid}`;
    const input = extra.editable && (extra.value || !extra.children.length);
    const content = input
      ? (extra.multiline
        ? `<textarea id="${id}" data-extra="${html(extra.uid)}" rows="3">${html(extra.value)}</textarea>`
        : `<input id="${id}" data-extra="${html(extra.uid)}" value="${html(extra.value)}" autocomplete="off">`)
      : extra.linked || !extra.children.length ? `<p class="extra-linked" id="${id}">${html(extra.linked || t`Sans valeur`)}</p>` : '';
    return `<div class="extra-row">
      <label class="extra-label"${input ? ` for="${id}"` : ''}>${html(extra.label)}</label>
      <div class="extra-value">${content}${extra.details ? `<small>${html(extra.details)}</small>` : ''}
        ${extra.children.length ? `<div class="extra-children">${extra.children.map(extraRow).join('')}</div>` : ''}</div>
      ${removeButton('extra', extra.uid, extra.label.toLocaleLowerCase('fr'))}
    </div>`;
  }

  function sourceRow(source, index, sources) {
    return `<div class="source-row">${textField({
      label: sources.length > 1 ? t`Source ${index + 1}` : t`Source`, value: source.text, wide: true,
      attrs: { id: `source-${source.uid}`, 'data-source': source.uid, 'data-suggest': 'source', placeholder: t`État civil de Bozel, livret de famille…` },
    })}${removeButton('source', source.uid, t`cette source`)}</div>`;
  }

  const marriageTitles = { civil: t`Mariage civil`, religious: t`Mariage religieux` };
  // Written in the file, so the same whatever the language of the screen.
  const marriageTypes = { civil: 'Civil', religious: 'Religieux' };
  const marriageTitle = item => marriageTitles[marriageKind(item.fields.TYPE)] ?? item.label;

  function marriageChoice(item) {
    const title = marriageTitle(item);
    const byPlace = !item.fields.TYPE && title !== kindsFor('union').MARR.label;
    return `<fieldset class="marriage-choice" aria-label="${t`Type de mariage`}"><div class="segmented">
      ${[['civil', t`Civil`], ['religious', t`Religieux`], ...byPlace ? [] : [['', t`Non précisé`]]].map(([value, label]) =>
        `<label><input type="radio" name="marriage-${html(item.uid)}" value="${value}" data-marriage="${html(item.uid)}"${(marriageTitles[value] ?? kindsFor('union').MARR.label) === title ? ' checked' : ''}><span>${html(label)}</span></label>`).join('')}
    </div></fieldset>`;
  }

  // The source is what a genealogist adds most; the rest opens on demand, or every card would end in a wall of buttons.
  function moreFields(item, hidden) {
    const open = state.detailed.has(item.uid);
    return `<div class="card-more">
        <button type="button" class="chip" data-add-source="${html(item.uid)}">${icon('plus')}${item.sources.length ? t`Autre source` : t`Source`}</button>
        ${hidden.length ? `<button type="button" class="chip" data-more="${html(item.uid)}" aria-expanded="${open}">${icon('chevron-down')}${t`Plus de détails`}</button>` : ''}
      </div>
      ${open && hidden.length ? `<div class="card-more" role="group" aria-label="${t`Plus de détails`}">${hidden.map(tag =>
        `<button type="button" class="chip" data-add-field="${tag}" data-uid="${html(item.uid)}">${icon('plus')}${html(fieldLabel(item, tag))}</button>`).join('')}</div>` : ''}`;
  }

  function itemCard(item, family) {
    const kind = kindsFor(item.scope)[item.tag];
    const label = item.tag === 'MARR' ? marriageTitle(item) : item.tag === 'EVEN' && item.fields.TYPE.trim() ? item.fields.TYPE.trim() : item.label;
    // The kind of marriage is chosen above the fields, unless the file gives it words of its own.
    const choosesKind = item.tag === 'MARR' && (!item.fields.TYPE || marriageKind(item.fields.TYPE));
    const blank = item.template && itemIsEmpty(item);
    const hidden = kind.more.filter(tag => !item.shown.includes(tag) && tag !== 'TYPE');
    const fields = [...(kind.typed ? ['TYPE'] : []), ...kind.fields, ...kind.more].filter(tag => item.shown.includes(tag) && !(tag === 'TYPE' && choosesKind));
    const value = kind.valueLabel ? textField({
      label: kind.valueLabel, value: item.value, className: 'field-value',
      attrs: { id: `field-${item.uid}-value`, 'data-item': item.uid, 'data-field': '', 'data-value': '', placeholder: kind.placeholder, 'data-suggest': item.tag === 'OCCU' ? 'job' : undefined },
    }) : '';
    return `<article class="editor-card${kind.group === 'facts' ? ' is-fact' : ''}" data-card="${html(item.uid)}"${family ? ` data-family="${html(family)}"` : ''}>
      <header class="card-head"><h4 id="title-${html(item.uid)}">${html(label)}</h4>${blank ? '' : removeButton('item', item.uid, label.toLocaleLowerCase('fr'))}</header>
      ${choosesKind ? marriageChoice(item) : ''}
      <div class="card-fields">${value}${fields.map(tag => itemField(item, tag)).join('')}</div>
      ${item.sources.map(sourceRow).join('')}
      ${moreFields(item, hidden)}
      ${item.template && item.tag === 'MARR' ? `<p class="marriage-hint">${t`Laisse vide si le couple n’est pas marié.`} <button type="button" class="link-button" data-married="${html(item.uid)}">${t`Marié, sans date connue`}</button></p>` : ''}
      ${item.extras.length ? `<div class="card-extras"><p>${t`Autres données de cet événement`}</p>${item.extras.map(extraRow).join('')}</div>` : ''}
    </article>`;
  }

  function picker(key, order, kinds, existing, label, more = '') {
    const open = state.picker === key;
    // BAPM and CHR are both "Baptême": offer one of them only.
    const options = order.filter(tag => kinds[tag] && tag !== 'BAPM').map(tag => {
      const taken = kinds[tag].single && existing.some(item => item.tag === tag);
      return `<button type="button" class="chip" data-add-item="${tag}" data-scope="${html(key)}"${taken ? ` disabled title="${t`Déjà renseigné`}"` : ''}>${html(kinds[tag].label)}</button>`;
    }).join('');
    return `<div class="editor-picker">
      <button type="button" class="add-button" data-picker="${html(key)}" aria-expanded="${open}">${icon('plus')} ${html(label)}</button>
      ${open ? `<div class="picker-options" role="group" aria-label="${html(label)}">${options}${more}</div>` : ''}
    </div>`;
  }

  function sorted(items, order) {
    return [...items].sort((a, b) => (a.index ?? 1e9) - (b.index ?? 1e9) || order.indexOf(a.tag) - order.indexOf(b.tag));
  }

  function section(id, title, description, content, iconName) {
    return `<section class="editor-section" id="editor-${id}" aria-labelledby="editor-${id}-title">
      <div class="section-title">${icon(iconName)}<h3 id="editor-${id}-title">${html(title)}</h3></div>
      ${description ? `<p class="section-intro">${html(description)}</p>` : ''}
      ${content}
    </section>`;
  }

  function identity() {
    const { name, sex } = state.form;
    const field = (key, label, extra = {}) => textField({
      label, value: name[key], attrs: { id: `name-${key}`, 'data-name': key, 'data-suggest': ['given', 'surname', 'suffix'].includes(key) ? key : undefined, ...extra },
    });
    const optional = [['nickname', t`Surnom`], ['suffix', t`Suffixe`]].filter(([key]) => !name[key] && !state.opened.has(key));
    const known = sexes.some(([value]) => value === sex) || !sex;
    return `<div class="card-fields identity-fields">
        ${field('given', t`Prénom(s)`, { placeholder: t`Marie Louise` })}
        ${field('surname', t`Nom de famille`, { placeholder: 'Dumas' })}
        ${name.nickname || state.opened.has('nickname') ? field('nickname', t`Surnom`, { placeholder: 'Mimi' }) : ''}
        ${name.suffix || state.opened.has('suffix') ? field('suffix', t`Suffixe`, { placeholder: t`fils, II…` }) : ''}
      </div>
      <fieldset class="sex-choice"><legend>${t`Sexe`}</legend><div class="segmented">
        ${[...sexes, ...(known ? [] : [[sex, sex]])].map(([value, label]) => `<label><input type="radio" name="editor-sex" value="${html(value)}" data-sex${sex === value ? ' checked' : ''}><span>${html(label)}</span></label>`).join('')}
      </div></fieldset>
      ${optional.length ? `<div class="card-more"><span>${t`Préciser`}</span>${optional.map(([key, label]) =>
        `<button type="button" class="chip" data-open-name="${key}">${icon('plus')}${label}</button>`).join('')}</div>` : ''}
      ${state.canHide ? `<label class="confidential-choice"><input type="checkbox" data-confidential aria-describedby="confidential-hint"${state.form.confidential ? ' checked' : ''}>
        <span><strong>${t`Fiche confidentielle`}</strong><small id="confidential-hint">${t`Les personnes avec qui tu partages l’arbre ne la voient pas. Elle est aussi retirée de l’export pour partager.`}</small></span></label>` : ''}`;
  }

  function noteRow(note, index, notes) {
    return `<div class="note-row">
      ${textField({ label: notes.length > 1 ? t`Note ${index + 1}` : t`Note`, value: note.text, multiline: true, wide: true, attrs: { id: `note-${note.uid}`, 'data-note': note.uid } })}
      ${removeButton('note', note.uid, t`cette note`)}
    </div>`;
  }

  // --- Family ------------------------------------------------------------------
  // Links are changed on a draft of the tree (family-draft.js) and saved with the rest of the form.

  const draft = () => state.drafts.at(-1);
  const kinName = id => id === draft().id ? fullName() || t`cette personne` : draft().project.people.get(id)?.name ?? '';
  const kinNames = ids => listText(ids.map(kinName));
  const gendered = (id, female, male, other) => ({ F: female, M: male })[draft().project.people.get(id).sex] ?? other;
  const createdPeople = () => new Set(draft().created);
  const overview = () => familyOverview(draft().project, draft().id);

  const relativeCount = (families, ...members) => new Set(families.flatMap(item => members.flatMap(key => item[key]))).size;

  // Asking for a second click says first what the change does to the others.
  function detachButton(kind, uid, label, text, symbol = 'unlink', caption = '') {
    const armed = isArmed(kind, uid);
    return `<button type="button" class="editor-remove${armed ? ' armed' : ''}" data-remove="${kind}" data-uid="${html(uid)}"
      aria-label="${html(armed ? t`Confirmer : ${label}` : label)}" title="${html(armed ? t`Cliquer encore pour confirmer` : label)}">
      ${icon(symbol)}${armed ? `<span>${text}</span>` : caption ? `<span>${caption}</span>` : ''}</button>`;
  }

  const consequence = (kind, uid, text) => text && isArmed(kind, uid) ? `<p class="kin-consequence" role="status">${icon('triangle-alert')}<span>${html(text)}</span></p>` : '';

  function kinRow(family, id, role, text = '') {
    const uid = `${family.id} ${id}`;
    const person = draft().project.people.get(id);
    const created = createdPeople().has(id);
    if (state.adder?.personId === id) return relativePanel();
    return `<div class="kin-row"><span class="kin-entry"><span class="relative-role">${html(role)}</span>
        <span class="kin-name"><strong>${html(person.name)}</strong><small>${html(lifespan(person))}</small></span></span>
        ${created ? `<button type="button" class="chip" data-edit-relative="${html(id)}">${icon('pencil')} ${t`Corriger`}</button>` : ''}
        ${detachButton('member', uid, t`Détacher ${person.name} de cette famille`, t`Détacher ?`)}</div>${consequence('member', uid, text)}`;
  }

  const adderKey = (role, familyId = '') => `${role}:${familyId}`;
  const isAdding = (role, familyId = '') => state.adder && !state.adder.personId && adderKey(state.adder.role, state.adder.familyId) === adderKey(role, familyId);

  function addRelative(role, family, label, className = 'kin-add') {
    const familyId = family?.id ?? '';
    return isAdding(role, familyId) ? relativePanel()
      : `<button type="button" class="${className}" data-add-relative="${role}" data-family="${html(familyId)}">${icon('plus')} ${html(label)}</button>`;
  }

  function originBlock({ family, parents, siblings }, index, all) {
    const uid = family?.id ?? '';
    const self = draft().id;
    const parentLeft = id => siblings.length ? t`${kinName(id)} reste parent de ${kinNames(siblings)}.` : '';
    const siblingLeft = id => parents.length ? t`${kinName(id)} perdra son lien avec ${kinNames(parents)}.` : '';
    return `<div class="family-block">
      ${all.length > 1 ? `<div class="family-head"><h4>${t`Famille d’origine ${index + 1}`}</h4>
        ${detachButton('origin', uid, t`Retirer ${kinName(self)} de cette famille`, t`Retirer ?`)}</div>` : ''}
      ${consequence('origin', uid, t`Ses parents et ses frères et sœurs restent reliés entre eux.`)}
      <div class="family-card">
        ${parents.map(id => kinRow(family, id, gendered(id, t`Mère`, t`Père`, t`Parent`), parentLeft(id))).join('')}
        ${parents.length < 2 ? addRelative('parent', family, parents.length ? t`Ajouter l’autre parent` : t`Ajouter un parent`) : ''}
        ${siblings.map(id => kinRow(family, id, gendered(id, t`Sœur`, t`Frère`, t`Fratrie`), siblingLeft(id))).join('')}
        ${addRelative('sibling', family, t`Ajouter un frère ou une sœur`)}
      </div>
    </div>`;
  }

  /** Every union has the fields of a marriage at hand; left empty, they write nothing. */
  function offerMarriages() {
    for (const union of state.canLink ? state.form.unions : []) {
      if (!union.items.some(item => item.tag === 'MARR')) union.items.unshift({ ...newItem('MARR', 'union'), template: true });
    }
  }

  function unionBlock({ family, partners, children }) {
    const union = state.form.unions.find(item => item.familyId === family.id);
    const title = partners.length ? t`Union avec ${kinNames(partners)}` : t`Union, partenaire non renseigné`;
    const alone = children.length ? id => t`${kinName(id)} ne sera plus parent de ${kinNames(children)}.` : () => '';
    const cards = items => items.map(item => itemCard(item, family.id)).join('');
    const events = sorted(union.items, unionOrder);
    const marriages = events.filter(item => item.tag === 'MARR');
    return `<div class="family-block" data-union="${html(family.id)}">
      <div class="family-head"><h4>${html(title)}</h4>${detachButton('union', family.id, t`Supprimer cette union`, t`Supprimer ?`, 'trash-2')}</div>
      ${consequence('union', family.id, children.length
        ? t`Les événements du couple seront effacés et les enfants détachés du couple. Les fiches restent dans l’arbre.`
        : t`Les événements du couple seront effacés. Les fiches restent dans l’arbre.`)}
      <div class="family-card">
        ${partners.map(id => kinRow(family, id, t`Partenaire`, alone(id))).join('')}
        ${partners.length ? '' : addRelative('partner', family, t`Ajouter le partenaire`)}
      </div>
      <div class="card-list">${cards(marriages)}${cards(events.filter(item => item.tag !== 'MARR'))}${union.notes.map(noteRow).join('')}</div>
      <div class="union-actions">
        ${marriages.length === 1 ? `<button type="button" class="add-button" data-other-marriage="${html(family.id)}">${icon('plus')} ${t`Ajouter un autre mariage`}</button>` : ''}
        ${picker(`union:${family.id}`, unionOrder.filter(tag => tag !== 'MARR'), kindsFor('union'), union.items,
          t`Ajouter un autre événement`, `<button type="button" class="chip" data-union-note="${html(family.id)}">${t`Note`}</button>`)}
      </div>
      <div class="family-card">
        ${children.map(id => kinRow(family, id, gendered(id, t`Fille`, t`Fils`, t`Enfant`))).join('')}
        ${addRelative('child', family, t`Ajouter un enfant`)}
      </div>
      ${union.extras.length ? `<details class="card-extras"><summary>${t`Autres données de l’union (${union.extras.length})`}</summary>${union.extras.map(extraRow).join('')}</details>` : ''}
    </div>`;
  }

  function originSection() {
    const { origins } = overview();
    return (origins.length ? origins : [{ family: null, parents: [], siblings: [] }]).map(originBlock).join('');
  }

  function unionSection() {
    const { unions } = overview();
    return `${unions.map(unionBlock).join('')}
      <div class="family-block union-actions">
        ${addRelative('partner', null, t`Ajouter une union`, 'add-button')}
        ${unions.length ? '' : addRelative('child', null, t`Ajouter un enfant`, 'add-button')}
      </div>`;
  }

  // Finding or creating the relative, in place of the button that asked for it.
  const panelTitle = ({ role, familyId, personId }) => personId ? t`Corriger ${kinName(personId)}` : {
    parent: t`Ajouter un parent`, sibling: t`Ajouter un frère ou une sœur`, child: t`Ajouter un enfant`,
    partner: familyId ? t`Ajouter le partenaire` : t`Ajouter une union`,
  }[role];

  function relativePanel() {
    const { step } = state.adder;
    const content = { search: searchStep, create: createStep, couple: coupleStep, warning: warningStep }[step]();
    return `<div class="kin-panel" role="group" aria-labelledby="kin-panel-title">
      <div class="family-head"><h5 id="kin-panel-title">${html(panelTitle(state.adder))}</h5>
        <button type="button" class="editor-remove" data-close-relative aria-label="${t`Fermer`}" title="${t`Fermer`}">${icon('x')}</button></div>
      ${content}
      <p class="form-error" id="kin-error" role="alert">${html(state.adder.error)}</p>
    </div>`;
  }

  function searchStep() {
    const { role, familyId, query } = state.adder;
    return `<label class="link-search">${icon('search')}<input id="kin-search" type="search" data-kin-search value="${html(query)}" aria-label="${t`Rechercher une personne de l’arbre`}" aria-controls="kin-results" placeholder="${t`Rechercher une personne de l’arbre…`}" autocomplete="off"></label>
      <div id="kin-results">${searchResults()}</div>
      <div class="kin-choices"><button type="button" class="secondary" data-create-relative>${icon('user-plus')} ${t`Créer une nouvelle personne`}</button>
        ${role === 'partner' && !familyId ? `<button type="button" class="secondary" data-unknown-partner>${t`Partenaire inconnu`}</button>` : ''}</div>`;
  }

  const request = () => {
    const { role, familyId } = state.adder;
    return { anchorId: draft().id, role, familyId };
  };

  function searchResults() {
    const { query } = state.adder;
    if (!query.trim()) return `<p class="link-hint">${t`Cherche la personne si elle est déjà dans l’arbre, sinon crée-la.`}</p>`;
    const { project, id } = draft();
    const matches = findPeople(project, query, id);
    return matches.length ? matches.map(person => {
      const { error } = planLink(project, { ...request(), personId: person.id });
      return `<button type="button" class="link-result" data-candidate="${html(person.id)}"${error ? ' disabled' : ''}>
        <strong>${html(person.name)}</strong><small>${html(error || lifespan(person) || t`Dates inconnues`)}</small></button>`;
    }).join('') : `<p class="link-hint">${t`Personne de ce nom dans l’arbre.`}</p>`;
  }

  function createStep() {
    const { fields, death, personId } = state.adder;
    const field = (key, label, extra = {}, hint = '') => textField({
      label, value: fields[key], className: extra.className ?? '', hint,
      attrs: { id: `kin-${key}`, 'data-kin': key, 'data-suggest': extra.suggest, placeholder: extra.placeholder, 'aria-describedby': hint ? `kin-${key}-hint` : undefined },
    });
    const date = (key, label) => field(key, label, { className: 'field-date', suggest: 'date', placeholder: fieldKinds.DATE.placeholder }, dateHint(`kin-${key}`, fields[key]));
    const place = (key, label) => field(key, label, { className: 'field-place', suggest: 'place', placeholder: fieldKinds.PLAC.placeholder });
    return `<div class="card-fields">
        ${field('given', t`Prénom(s)`, { suggest: 'given' })}${field('surname', t`Nom de famille`, { suggest: 'surname' })}
        <fieldset class="sex-choice"><legend>${t`Sexe`}</legend><div class="segmented">${sexes.map(([value, label]) =>
          `<label><input type="radio" name="kin-sex" value="${value}" data-kin="sex"${fields.sex === value ? ' checked' : ''}><span>${html(label)}</span></label>`).join('')}</div></fieldset>
        ${date('birthDate', t`Date de naissance`)}${place('birthPlace', t`Lieu de naissance`)}
        ${death ? `${date('deathDate', t`Date de décès`)}${place('deathPlace', t`Lieu de décès`)}` : ''}
      </div>
      ${death ? '' : `<div class="card-more"><span>${t`Préciser`}</span><button type="button" class="chip" data-kin-death>${icon('plus')}${itemKinds.DEAT.label}</button></div>`}
      <div class="kin-choices">${personId ? '' : `<button type="button" class="secondary" data-search-relative>${icon('search')} ${t`Chercher dans l’arbre`}</button>`}
        <button type="button" class="import" data-commit-relative>${personId ? t`Corriger` : t`Ajouter`}</button></div>`;
  }

  function coupleStep() {
    const { candidate, couples } = state.adder;
    const person = kinName(candidate);
    return `<p>${html(t`${person} est déjà en couple dans l’arbre. Qui est l’autre parent ?`)}</p>
      <div class="kin-options-list">${couples.map(({ familyId, partners }) =>
        `<button type="button" class="link-result" data-couple="${html(familyId)}"><strong>${html(kinNames(partners))}</strong><small>${html(t`Les deux parents seront reliés`)}</small></button>`).join('')}
        <button type="button" class="link-result" data-couple=""><strong>${t`Quelqu’un d’autre, ou inconnu`}</strong><small>${html(t`Seul le lien avec ${person} sera ajouté`)}</small></button></div>`;
  }

  function warningStep() {
    return `<div class="kin-warning" role="alert"><p>${html(state.adder.warnings.join(' '))}</p><div class="kin-choices">
      <button type="button" class="secondary" data-search-relative>${t`Choisir quelqu’un d’autre`}</button>
      <button type="button" class="import" data-confirm-relative>${t`Relier quand même`}</button></div></div>`;
  }

  const relativeTyped = () => state.adder?.step === 'create' && JSON.stringify(state.adder.fields) !== state.adder.untouched;

  function openAdder(role, familyId = '') {
    // A new person has no record yet: the draft gets one, under the name typed so far.
    if (!state.form.id && !state.form.relations.length) state.drafts = [{ ...startDraft(state.project, null, state.form.name), created: [] }];
    // An address may leave the family out when there is only one it can be.
    const { origins, unions } = overview();
    if (role === 'child') familyId ||= unions.length === 1 ? unions[0].family.id : '';
    else if (role !== 'partner') familyId ||= origins[0]?.family.id ?? '';
    state.adder = { role, familyId, step: 'search', query: '', fields: null, untouched: '', death: false, error: '' };
    state.adder.error = planLink(draft().project, request()).error ?? '';
    render('#kin-search');
    // Both parents are known, or the union is gone: there is nothing to add there.
    if (!body.querySelector('.kin-panel')) state.adder = null;
  }

  function startCreating() {
    const { adder, form } = state;
    const blank = { given: '', surname: '', sex: '', birthDate: '', birthPlace: '', deathDate: '', deathPlace: '' };
    adder.fields = { ...blank, ...relativePrefill(draft().project, request(), { surname: form.name.surname.trim(), sex: form.sex }) };
    adder.untouched = JSON.stringify(adder.fields);
    adder.fields.given = adder.query.trim().replace(/\s+/g, ' ');
    adder.step = 'create';
    adder.error = '';
    render('#kin-given');
  }

  function editRelative(id) {
    const change = state.form.relations.findLast(item => item.fields && (item.personId === id || item.createdId === id));
    const fields = { ...change.fields };
    state.adder = { personId: id, step: 'create', query: '', fields, untouched: JSON.stringify(fields), death: Boolean(fields.deathDate || fields.deathPlace), error: '' };
    render('#kin-given');
  }

  /** Applies a change to the draft; the unions of the form follow the families of the draft. */
  function changeFamily(change) {
    const before = draft();
    const result = applyFamilyChange(before.project, change);
    const created = [...before.created];
    if (change.type === 'link' && change.fields) {
      change.createdId = result.personId;
      created.push(result.personId);
    }
    state.drafts.push({ project: result.project, id: before.id, created: created.filter(id => result.project.people.has(id)) });
    state.form.relations.push(change);
    const known = new Map(state.form.unions.map(union => [union.familyId, union]));
    state.form.unions = overview().unions.map(({ family }) => known.get(family.id) ?? newUnion(family.id));
    return result;
  }

  const saysMore = union => union.notes.length > 0 || union.items.some(item => !item.template || !itemIsEmpty(item));

  // Goes back over the last change, when removing a link only takes back what was just added.
  function takeBack(personId) {
    const last = state.form.relations.at(-1);
    // A parent chosen with the couple they form was linked the other way round.
    const added = last?.personId === draft().id ? last.anchorId : last?.personId ?? last?.createdId;
    if (last?.type !== 'link' || added !== personId || state.drafts.length < 2) return false;
    const { project } = state.drafts.at(-2);
    const lost = state.form.unions.filter(union => !project.families.has(union.familyId));
    const back = familyOverview(project, draft().id).unions.some(({ family }) => !state.form.unions.some(union => union.familyId === family.id));
    // Events already written for the new union, or a union that was folded into another, are not to be lost.
    if (back || lost.some(saysMore)) return false;
    state.drafts.pop();
    state.form.relations.pop();
    state.form.unions = state.form.unions.filter(union => !lost.includes(union));
    return true;
  }

  function detach(familyId, personId) {
    if (takeBack(personId)) return;
    const self = draft().id;
    const origin = draft().project.families.get(familyId);
    changeFamily(origin.children.has(self) && origin.parents.has(personId) ? { type: 'parent', familyId, personId, childId: self } : { type: 'unlink', familyId, personId });
    const union = state.form.unions.find(item => item.familyId === familyId);
    const family = draft().project.families.get(familyId);
    if (union?.created && !saysMore(union) && family.parents.size + family.children.size < 2) changeFamily({ type: 'dissolve', familyId });
    if (createdPeople().has(personId) && !draft().project.people.get(personId).families.size) changeFamily({ type: 'discard', personId });
  }

  function linkRelative(link) {
    let result;
    try {
      result = changeFamily({ type: 'link', ...link });
    } catch (error) {
      state.adder.error = error.message;
      return render(link.fields ? '#kin-given' : '#kin-search');
    }
    const { role } = state.adder;
    state.adder = null;
    // After a partner, the marriage; after anyone else, the next one to add.
    const block = `[data-union="${CSS.escape(result.familyId)}"]`;
    render(role === 'partner' ? `${block} [data-field="DATE"]` : `[data-add-relative="${role}"]${role === 'child' ? `[data-family="${CSS.escape(result.familyId)}"]` : ''}`);
  }

  function chooseCandidate(personId, { checked = false, single = false } = {}) {
    const { adder } = state;
    const link = { ...request(), personId };
    const plan = planLink(draft().project, link);
    if (!plan.error && plan.warnings.length && !checked) {
      Object.assign(adder, { step: 'warning', candidate: personId, warnings: plan.warnings, error: '' });
      return render('[data-confirm-relative]');
    }
    const couples = adder.role === 'parent' && !single ? couplesOfParent(draft().project, link) : [];
    if (couples.length) {
      Object.assign(adder, { step: 'couple', candidate: personId, couples, error: '' });
      return render('[data-couple]');
    }
    linkRelative(link);
  }

  function chooseCouple(familyId) {
    const { candidate } = state.adder;
    if (!familyId) return chooseCandidate(candidate, { checked: true, single: true });
    linkRelative({ anchorId: candidate, role: 'child', familyId, personId: draft().id });
  }

  /** Adds, or corrects, the person of the small form. Returns whether it worked. */
  function commitRelative() {
    const { adder } = state;
    const fields = { ...adder.fields };
    const wrong = ['birthDate', 'deathDate'].find(key => describeDateInput(fields[key]).error);
    const missing = !fields.given.trim() && !fields.surname.trim();
    if (wrong || missing) {
      adder.error = missing ? t`Saisis au moins un prénom ou un nom.` : describeDateInput(fields[wrong]).text;
      render(`#kin-${wrong && !missing ? wrong : 'given'}`);
      return false;
    }
    if (!adder.personId) {
      linkRelative({ ...request(), fields });
      return !state.adder;
    }
    try {
      changeFamily({ type: 'update', personId: adder.personId, fields });
    } catch (error) {
      adder.error = error.message;
      render('#kin-given');
      return false;
    }
    state.adder = null;
    render(`[data-edit-relative="${CSS.escape(adder.personId)}"]`);
    return true;
  }

  function closeAdder() {
    const { role, familyId, personId } = state.adder;
    state.adder = null;
    render(personId ? `[data-edit-relative="${CSS.escape(personId)}"]` : `[data-add-relative="${role}"][data-family="${CSS.escape(familyId)}"]`);
  }

  function onFamilyClick(button) {
    const { dataset } = button;
    if (dataset.addRelative) openAdder(dataset.addRelative, dataset.family);
    else if (button.hasAttribute('data-close-relative')) closeAdder();
    else if (button.hasAttribute('data-create-relative')) startCreating();
    else if (button.hasAttribute('data-search-relative')) {
      Object.assign(state.adder, { step: 'search', error: '' });
      render('#kin-search');
    } else if (button.hasAttribute('data-unknown-partner')) {
      const { familyId } = changeFamily({ type: 'union', anchorId: draft().id });
      state.adder = null;
      render(`[data-union="${CSS.escape(familyId)}"] [data-field="DATE"]`);
    } else if (dataset.candidate) chooseCandidate(dataset.candidate);
    else if (button.hasAttribute('data-confirm-relative')) chooseCandidate(state.adder.candidate, { checked: true });
    else if (dataset.couple !== undefined) chooseCouple(dataset.couple);
    else if (button.hasAttribute('data-commit-relative')) commitRelative();
    else if (button.hasAttribute('data-kin-death')) {
      state.adder.death = true;
      render('#kin-deathDate');
    } else if (dataset.editRelative) editRelative(dataset.editRelative);
    else if (dataset.otherMarriage) {
      const { items } = state.form.unions.find(union => union.familyId === dataset.otherMarriage);
      const item = newItem('MARR', 'union');
      const first = items.find(other => other.tag === 'MARR');
      item.fields.TYPE = marriageTypes[marriageKind(first.fields.TYPE) === 'religious' ? 'civil' : 'religious'];
      items.push(item);
      render(`[data-card="${item.uid}"] [data-field="DATE"]`);
    } else if (dataset.married) {
      findItem(dataset.married).template = false;
      render(`[data-card="${dataset.married}"] [data-field="DATE"]`);
    } else if (dataset.unionNote) {
      const note = newNote();
      state.form.unions.find(union => union.familyId === dataset.unionNote).notes.push(note);
      state.picker = null;
      render(`[data-note="${note.uid}"]`);
    } else return false;
    return true;
  }

  function sections() {
    const { form } = state;
    const life = form.items.filter(item => itemKinds[item.tag].group !== 'facts');
    const facts = form.items.filter(item => itemKinds[item.tag].group === 'facts');
    const factKinds = Object.fromEntries(factOrder.map(tag => [tag, itemKinds[tag]]));
    const lifeKinds = Object.fromEntries(lifeOrder.map(tag => [tag, itemKinds[tag]]));
    const list = [
      ['identity', t`Identité`, 'user', 1, section('identity', t`Identité`, '', identity(), 'user')],
      ['life', t`Événements`, 'calendar', life.length, section('life', t`Événements de vie`, life.length ? '' : t`Naissance, baptême, décès… Ajoute ce que tu sais, même une simple année.`,
        `<div class="card-list">${sorted(life, lifeOrder).map(item => itemCard(item)).join('')}</div>${picker('person', lifeOrder, lifeKinds, life, t`Ajouter un événement`)}`, 'calendar')],
      ...(state.canLink ? [
        ['family', t`Parents`, 'users', relativeCount(overview().origins, 'parents', 'siblings'), section('family', t`Parents et fratrie`, '', originSection(), 'users')],
        ['unions', t`Unions`, 'heart', overview().unions.length, section('unions', t`Unions et enfants`, '', unionSection(), 'heart')],
      ] : []),
      ['facts', t`Parcours`, 'briefcase', facts.length, section('facts', t`Profession et parcours`, facts.length ? '' : t`Métiers, lieux de vie, études, titres…`,
        `<div class="card-list">${sorted(facts, factOrder).map(item => itemCard(item)).join('')}</div>${picker('facts', factOrder, factKinds, facts, t`Ajouter une information`)}`, 'briefcase')],
    ];
    list.push(['notes', t`Notes`, 'sticky-note', form.notes.length, section('notes', t`Notes`, form.notes.length ? '' : t`Anecdotes, souvenirs, pistes de recherche…`,
      `<div class="card-list">${form.notes.map(noteRow).join('')}</div>
      <button type="button" class="add-button" data-add-note>${icon('plus')} ${t`Ajouter une note`}</button>`, 'sticky-note')]);
    if (form.extras.length) {
      list.push(['extras', t`Autres`, 'database', form.extras.length, section('extras', t`Autres données du fichier`,
        t`Sources, documents, identifiants et champs propres au logiciel d’origine. Tu peux corriger leur texte ou les supprimer.`,
        `<div class="extras-list">${form.extras.map(extraRow).join('')}</div>`, 'database')]);
    }
    return list;
  }

  function renderHeader() {
    const name = fullName();
    $('#editor-title').textContent = name || t`Nouvelle personne`;
    const initials = [state.form.name.given, state.form.name.surname].map(part => part.trim()[0] || '').join('').toLocaleUpperCase('fr');
    const avatar = $('#editor-avatar');
    avatar.textContent = initials || '?';
    avatar.className = `avatar ${state.form.sex === 'F' ? 'rose' : state.form.sex === 'M' ? 'sage' : 'neutral'}`;
    showPortrait(avatar, state.form.id);
  }

  function renderStatus() {
    const changed = dirty();
    $('#editor-status').textContent = changed ? t`Modifications non enregistrées` : state.form.id ? t`Aucune modification` : '';
    $('#editor-status').classList.toggle('is-dirty', changed);
  }

  function render(focus) {
    offerMarriages();
    const scroll = body.scrollTop;
    const list = sections();
    tabs.innerHTML = list.map(([id, label, , count]) =>
      `<button type="button" data-tab="${id}"><span>${html(label)}</span>${id !== 'identity' && count ? `<small>${count}</small>` : ''}</button>`).join('');
    body.innerHTML = list.map(entry => entry[4]).join('');
    body.scrollTop = scroll;
    renderHeader();
    renderStatus();
    updateTabs();
    if (focus) {
      const target = typeof focus === 'string' ? body.querySelector(focus) : focus;
      target?.focus({ preventScroll: true });
      target?.closest('.kin-panel, .editor-card, .note-row, .family-block, .editor-section')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function updateTabs() {
    const top = body.getBoundingClientRect().top + 24;
    let current = null;
    for (const element of body.querySelectorAll('.editor-section')) if (element.getBoundingClientRect().top <= top) current = element.id;
    if (body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 4) current = body.querySelector('.editor-section:last-child')?.id;
    current ??= body.querySelector('.editor-section')?.id;
    for (const tab of tabs.querySelectorAll('[data-tab]')) {
      const isCurrent = `editor-${tab.dataset.tab}` === current;
      tab.setAttribute('aria-current', String(isCurrent));
      // On a narrow screen the strip scrolls: keep the current tab in sight.
      if (isCurrent) tabs.scrollLeft = tab.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - tab.offsetWidth) / 2;
    }
  }

  function setError(message = '', target = null) {
    for (const invalid of body.querySelectorAll('[aria-invalid="true"]')) invalid.removeAttribute('aria-invalid');
    $('#editor-error').textContent = message;
    if (target) {
      target.setAttribute('aria-invalid', 'true');
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target.focus({ preventScroll: true });
    }
  }

  function setConfirm(open) {
    // Leaving a field counts as typing in it, which would take the question back at once.
    if (open && body.contains(document.activeElement)) document.activeElement.blur();
    state.confirming = open;
    $('.editor-confirm').hidden = !open;
    $('.editor-buttons').hidden = open;
    if (open) $('#keep-editing').focus();
  }

  // closeAll leaves the profile as well, instead of going back to reading it.
  function requestClose(closeAll = false) {
    if (!state || state.busy) return;
    state.closeAll = closeAll;
    if (dirty() && !state.confirming) return setConfirm(true);
    leave();
  }

  function leave() {
    const { closeAll } = state;
    dialog.close();
    onClose(closeAll);
  }

  function setBusy(busy) {
    state.busy = busy;
    for (const control of dialog.querySelectorAll('button, input, textarea')) control.disabled = busy;
    $('#save-person').textContent = busy ? t`Enregistrement…` : t`Enregistrer`;
  }

  async function save() {
    if (!state || state.busy) return;
    // A relative being typed is meant to be saved with the rest.
    if (relativeTyped() && !commitRelative()) return;
    setError();
    setBusy(true);
    try {
      await onSave(state.form, state.initial);
      state = null;
      dialog.close();
      onClose(false);
    } catch (error) {
      reportError(error, 'save');
      if (!state) return;
      setBusy(false);
      render();
      const { uid, field } = error.field ?? {};
      const target = uid === 'name' ? body.querySelector(`[data-name="${field}"]`)
        : uid ? body.querySelector(`[data-item="${uid}"][data-field="${field}"], [data-note="${uid}"], [data-source="${uid}"]`) : null;
      setError(error.message || t`Impossible d’enregistrer cette fiche.`, target);
    }
  }

  function showDateHint(input) {
    const hint = body.querySelector(`#${CSS.escape(input.id)}-hint`);
    const { text, error, warning } = dateReading(input.value);
    hint.textContent = text;
    hint.className = `field-hint${error ? ' is-error' : warning ? ' is-warning' : ''}`;
  }

  // Typing updates the form without redrawing, so focus and the caret stay put.
  function onInput(event) {
    const target = event.target;
    if (!state || !target.matches('input, textarea')) return;
    if (state.confirming) setConfirm(false);
    target.removeAttribute('aria-invalid');
    if (target.dataset.name) state.form.name[target.dataset.name] = target.value;
    else if (target.hasAttribute('data-kin-search')) {
      if (event.type !== 'input') return;
      state.adder.query = target.value;
      body.querySelector('#kin-results').innerHTML = searchResults();
    } else if (target.dataset.marriage) {
      const item = findItem(target.dataset.marriage);
      if (!item) return;
      item.fields.TYPE = marriageTypes[target.value] ?? '';
      body.querySelector(`#title-${CSS.escape(item.uid)}`).textContent = marriageTitle(item);
    } else if (target.dataset.kin) {
      // A field taken off the screen says once more that it changed.
      if (!state.adder?.fields) return;
      state.adder.fields[target.dataset.kin] = target.value;
      if (target.dataset.suggest === 'date') showDateHint(target);
    } else if (target.hasAttribute('data-confidential')) state.form.confidential = target.checked;
    else if (target.hasAttribute('data-sex')) state.form.sex = target.value;
    else if (target.dataset.note) findNote(target.dataset.note).text = target.value;
    else if (target.dataset.source) findSource(target.dataset.source).text = target.value;
    else if (target.dataset.extra) findExtra(target.dataset.extra).value = target.value;
    else if (target.dataset.item) {
      const item = findItem(target.dataset.item);
      if (target.hasAttribute('data-value')) item.value = target.value;
      else item.fields[target.dataset.field] = target.value;
      if (target.dataset.field === 'DATE') showDateHint(target);
      if (target.dataset.field === 'TYPE' && item.tag === 'EVEN') body.querySelector(`#title-${CSS.escape(item.uid)}`).textContent = target.value.trim() || item.label;
    }
    renderHeader();
    renderStatus();
  }

  function remove(kind, uid) {
    const { form } = state;
    if (kind === 'member') detach(...uid.split(' '));
    if (kind === 'origin') changeFamily({ type: 'unlink', familyId: uid, personId: draft().id });
    if (kind === 'union') changeFamily({ type: 'dissolve', familyId: uid });
    if (kind === 'note') for (const owner of [form, ...form.unions]) owner.notes = owner.notes.filter(note => note.uid !== uid);
    if (kind === 'item') {
      form.items = form.items.filter(item => item.uid !== uid);
      for (const union of form.unions) union.items = union.items.filter(item => item.uid !== uid);
    }
    if (kind === 'source') for (const item of allItems()) item.sources = item.sources.filter(source => source.uid !== uid);
    if (kind === 'extra') {
      const prune = extras => extras.filter(extra => extra.uid !== uid).map(extra => ({ ...extra, children: prune(extra.children) }));
      form.extras = prune(form.extras);
      for (const owner of [...form.unions, ...allItems()]) owner.extras = prune(owner.extras);
    }
  }

  function onClick(event) {
    const button = event.target.closest('button');
    // Clicking elsewhere calls off what was waiting for a second click.
    if (state?.armed && !button && !state.busy && !event.target.closest('input, textarea, label, summary')) {
      state.armed = null;
      return render();
    }
    if (!state || !button || button.disabled) return;
    if (button.id === 'close-editor') return requestClose(true);
    if (button.id === 'cancel-editor' || button.id === 'view-person') return requestClose();
    if (button.id === 'discard-editor') return leave();
    if (button.id === 'keep-editing') {
      setConfirm(false);
      return $('#save-person').focus();
    }
    const { dataset } = button;
    if (dataset.tab) {
      state.section = dataset.tab;
      onSection();
      body.querySelector(`#editor-${dataset.tab}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    if (dataset.remove) {
      const key = `${dataset.remove}:${dataset.uid}`;
      if (state.armed !== key) {
        state.armed = key;
        return render(`[data-remove="${dataset.remove}"][data-uid="${CSS.escape(dataset.uid)}"]`);
      }
      state.armed = null;
      // What is being added may concern the family about to change.
      if (['member', 'origin', 'union'].includes(dataset.remove)) state.adder = null;
      remove(dataset.remove, dataset.uid);
      return render();
    }
    state.armed = null;
    if (onFamilyClick(button)) return;
    if (dataset.picker) {
      state.picker = state.picker === dataset.picker ? null : dataset.picker;
      return render(state.picker ? `[data-scope="${CSS.escape(dataset.picker)}"]:not(:disabled)` : `[data-picker="${CSS.escape(dataset.picker)}"]`);
    }
    if (dataset.addItem) {
      const scope = dataset.scope;
      const item = newItem(dataset.addItem, scope.startsWith('union:') ? 'union' : 'person');
      if (scope.startsWith('union:')) state.form.unions.find(union => `union:${union.familyId}` === scope).items.push(item);
      else state.form.items.push(item);
      state.picker = null;
      return render(`[data-card="${item.uid}"] input`);
    }
    if (dataset.more) {
      if (!state.detailed.delete(dataset.more)) state.detailed.add(dataset.more);
      return render(state.detailed.has(dataset.more) ? `[data-add-field][data-uid="${CSS.escape(dataset.more)}"]` : `[data-more="${CSS.escape(dataset.more)}"]`);
    }
    if (dataset.addField) {
      const item = findItem(dataset.uid);
      item.shown.push(dataset.addField);
      return render(`[data-item="${dataset.uid}"][data-field="${dataset.addField}"]`);
    }
    if (dataset.addSource) {
      const source = newSource();
      findItem(dataset.addSource).sources.push(source);
      return render(`[data-source="${source.uid}"]`);
    }
    if (dataset.openName) {
      state.opened.add(dataset.openName);
      return render(`[data-name="${dataset.openName}"]`);
    }
    if (button.hasAttribute('data-add-note')) {
      const note = newNote();
      state.form.notes.push(note);
      return render(`[data-note="${note.uid}"]`);
    }
  }

  // A second click on the chosen sex clears it.
  body.addEventListener('click', event => {
    const radio = event.target.closest('input[data-sex]');
    if (!radio || !state) return;
    if (radio.dataset.wasChecked === 'true') {
      radio.checked = false;
      state.form.sex = '';
      renderHeader();
      renderStatus();
    }
    for (const other of body.querySelectorAll('input[data-sex]')) other.dataset.wasChecked = String(other.checked);
  });
  body.addEventListener('input', onInput);
  body.addEventListener('change', onInput);
  body.addEventListener('scroll', updateTabs, { passive: true });
  dialog.addEventListener('click', onClick);
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    save();
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      save();
    } else if (event.key === 'Enter' && event.target.closest('.kin-panel') && event.target.matches('input') && !event.defaultPrevented) {
      event.preventDefault();
      if (event.isComposing) return;
      if (event.target.dataset.kin) commitRelative();
      else body.querySelector('#kin-results .link-result:not(:disabled)')?.click();
    } else if (event.key === 'Enter' && event.target.matches('input') && !event.defaultPrevented) {
      // Enter in a field should not save half-finished work by surprise.
      event.preventDefault();
    }
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (dialog.querySelector('#editor-suggestions:not([hidden])')) return;
    if (state?.adder && !state.busy) closeAdder();
    else requestClose();
  });
  dialog.addEventListener('close', () => { if (!dialog.open) state = null; });

  return {
    show({ project, id = null, prefill = {}, eyebrow = '', context = '', section = '', existing = false, canHide = true, canLink = true, adding = null, union = '' }) {
      const { form, initial } = readPersonForm(project, id, prefill);
      state = {
        project, canLink, adder: null, drafts: [{ ...(canLink ? startDraft(project, id) : { project, id }), created: [] }],
        form, initial, snapshot: '', picker: null, armed: null, opened: new Set(), detailed: new Set(), busy: false, confirming: false, section, canHide,
      };
      offerMarriages();
      state.snapshot = JSON.stringify(form);
      $('#editor-eyebrow').textContent = eyebrow;
      $('#editor-eyebrow').hidden = !eyebrow;
      $('#editor-mode').hidden = !existing;
      $('#editor-context').textContent = context;
      $('#editor-context').hidden = !context;
      setError();
      dialog.showModal();
      setConfirm(false);
      setBusy(false);
      body.scrollTop = 0;
      render();
      // On a touch screen, a field in focus brings up the keyboard, over the profile one came to correct.
      const reading = existing && matchMedia('(pointer: coarse)').matches;
      const target = section && body.querySelector(`#editor-${section}`);
      if (target) {
        target.scrollIntoView({ block: 'start' });
        if (reading) body.focus({ preventScroll: true });
        else target.querySelector(section === 'family' ? '.kin-add' : section === 'unions' ? '[data-field="DATE"], .add-button' : 'input, textarea, .add-button')?.focus({ preventScroll: true });
      } else (reading ? body : body.querySelector('[data-name="given"]')).focus();
      const block = union && body.querySelector(`[data-union="${CSS.escape(union)}"]`);
      if (block) {
        block.scrollIntoView({ block: 'start' });
        block.querySelector('[data-field="DATE"]')?.focus({ preventScroll: true });
      }
      if (adding) openAdder(adding.role, adding.familyId);
    },
    /** The section asked for, by the way in or by its tab. */
    section: () => state?.section ?? '',
    dirty: () => Boolean(state && dirty()),
    requestClose,
  };
}
