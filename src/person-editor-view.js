import { listText, t } from './i18n.js';
import { reportError } from './error-report.js';
import { describeDateInput, fieldKinds, itemKinds, kindsFor, newItem, newNote, newSource, readPersonForm } from './person-form.js';

const sexes = [['F', t`Femme`], ['M', t`Homme`], ['X', t`Autre`], ['U', t`Inconnu`]];
const lifeOrder = ['BIRT', 'CHR', 'BAPM', 'CONF', 'FCOM', 'GRAD', 'ORDN', 'NATU', 'EMIG', 'IMMI', 'CENS', 'RETI', 'WILL', 'DEAT', 'BURI', 'CREM', 'PROB', 'EVEN'];
const factOrder = ['OCCU', 'RESI', 'EDUC', 'TITL', 'RELI', 'NATI', 'DSCR'];
const unionOrder = ['ENGA', 'MARB', 'MARC', 'MARR', 'DIVF', 'DIV', 'ANUL', 'EVEN'];
const suggestPools = { date: 'date', place: 'place', person: 'person' };

/**
 * The person editor: identity, life events, facts, unions, notes and every other
 * field of the record, grouped in sections. Saving is delegated to onSave(form, initial).
 */
export function createPersonEditor(dialog, { icon, html, onSave, onClose, onSection = () => {}, showPortrait = () => {} }) {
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
  const findNote = uid => state.form.notes.find(note => note.uid === uid);
  const dirty = () => JSON.stringify(state.form) !== state.snapshot;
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
    if (tag === 'AGNC' && item.tag !== 'DEAT') return t`Organisme responsable`;
    if (tag === 'DATE' && item.tag === 'RESI') return t`Date ou période`;
    return fieldKinds[tag].label;
  }

  function itemField(item, tag) {
    const spec = fieldKinds[tag];
    const id = `field-${item.uid}-${tag}`;
    const value = item.fields[tag] ?? '';
    const attrs = {
      id, 'data-item': item.uid, 'data-field': tag, placeholder: spec.placeholder,
      'data-suggest': suggestPools[spec.kind], 'aria-describedby': spec.kind === 'date' ? `${id}-hint` : undefined,
      inputmode: spec.kind === 'time' ? 'numeric' : undefined,
    };
    return textField({
      label: fieldLabel(item, tag), value, attrs, multiline: spec.kind === 'text',
      wide: spec.kind === 'text' || tag === 'TYPE', className: `field-${spec.kind || 'plain'}`,
      hint: spec.kind === 'date' ? dateHint(id, value) : '',
    });
  }

  function removeButton(kind, uid, label) {
    const armed = state.armed === `${kind}:${uid}`;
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

  function itemCard(item, family) {
    const kind = kindsFor(item.scope)[item.tag];
    const label = item.tag === 'EVEN' && item.fields.TYPE.trim() ? item.fields.TYPE.trim() : item.label;
    const hidden = kind.more.filter(tag => !item.shown.includes(tag));
    const fields = [...(kind.typed ? ['TYPE'] : []), ...kind.fields, ...kind.more].filter(tag => item.shown.includes(tag));
    const value = kind.valueLabel ? textField({
      label: kind.valueLabel, value: item.value, className: 'field-value',
      attrs: { id: `field-${item.uid}-value`, 'data-item': item.uid, 'data-field': '', 'data-value': '', placeholder: kind.placeholder, 'data-suggest': item.tag === 'OCCU' ? 'job' : undefined },
    }) : '';
    return `<article class="editor-card${kind.group === 'facts' ? ' is-fact' : ''}" data-card="${html(item.uid)}"${family ? ` data-family="${html(family)}"` : ''}>
      <header class="card-head"><h4 id="title-${html(item.uid)}">${html(label)}</h4>${removeButton('item', item.uid, label.toLocaleLowerCase('fr'))}</header>
      <div class="card-fields">${value}${fields.map(tag => itemField(item, tag)).join('')}</div>
      ${item.sources.map(sourceRow).join('')}
      <div class="card-more"><span>${t`Préciser`}</span>${hidden.map(tag =>
        `<button type="button" class="chip" data-add-field="${tag}" data-uid="${html(item.uid)}">${icon('plus')}${html(fieldLabel(item, tag))}</button>`).join('')}
        <button type="button" class="chip" data-add-source="${html(item.uid)}">${icon('plus')}${item.sources.length ? t`Autre source` : t`Source`}</button></div>
      ${item.extras.length ? `<div class="card-extras"><p>${t`Autres données de cet événement`}</p>${item.extras.map(extraRow).join('')}</div>` : ''}
    </article>`;
  }

  function picker(key, order, kinds, existing, label) {
    const open = state.picker === key;
    // BAPM and CHR are both "Baptême": offer one of them only.
    const options = order.filter(tag => kinds[tag] && tag !== 'BAPM').map(tag => {
      const taken = kinds[tag].single && existing.some(item => item.tag === tag);
      return `<button type="button" class="chip" data-add-item="${tag}" data-scope="${html(key)}"${taken ? ` disabled title="${t`Déjà renseigné`}"` : ''}>${html(kinds[tag].label)}</button>`;
    }).join('');
    return `<div class="editor-picker">
      <button type="button" class="add-button" data-picker="${html(key)}" aria-expanded="${open}">${icon('plus')} ${html(label)}</button>
      ${open ? `<div class="picker-options" role="group" aria-label="${html(label)}">${options}</div>` : ''}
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
      ['facts', t`Parcours`, 'briefcase', facts.length, section('facts', t`Profession et parcours`, facts.length ? '' : t`Métiers, lieux de vie, études, titres…`,
        `<div class="card-list">${sorted(facts, factOrder).map(item => itemCard(item)).join('')}</div>${picker('facts', factOrder, factKinds, facts, t`Ajouter une information`)}`, 'briefcase')],
    ];
    if (form.unions.length) {
      list.push(['unions', t`Unions`, 'heart', form.unions.length, section('unions', t`Unions`, t`Mariages et autres événements du couple. Les partenaires et les enfants se gèrent dans la section Famille de la fiche.`,
        form.unions.map((union, index) => `<div class="union-block">
          <h4 class="union-title">${html(union.partners.length ? t`Avec ${listText(union.partners)}` : t`Union ${index + 1}, partenaire non renseigné`)}</h4>
          <div class="card-list">${sorted(union.items, unionOrder).map(item => itemCard(item, union.familyId)).join('')}</div>
          ${picker(`union:${union.familyId}`, unionOrder, kindsFor('union'), union.items, t`Ajouter un événement du couple`)}
          ${union.extras.length ? `<details class="card-extras"><summary>${t`Autres données de l’union (${union.extras.length})`}</summary>${union.extras.map(extraRow).join('')}</details>` : ''}
        </div>`).join(''), 'heart')]);
    }
    list.push(['notes', t`Notes`, 'sticky-note', form.notes.length, section('notes', t`Notes`, form.notes.length ? '' : t`Anecdotes, souvenirs, pistes de recherche…`,
      `<div class="card-list">${form.notes.map((note, index) => `<div class="note-row">
        ${textField({ label: form.notes.length > 1 ? t`Note ${index + 1}` : t`Note`, value: note.text, multiline: true, wide: true, attrs: { id: `note-${note.uid}`, 'data-note': note.uid } })}
        ${removeButton('note', note.uid, t`cette note`)}
      </div>`).join('')}</div>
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
    const scroll = body.scrollTop;
    const list = sections();
    tabs.innerHTML = list.map(([id, label, iconName, count]) =>
      `<button type="button" data-tab="${id}">${icon(iconName)}<span>${html(label)}</span>${id !== 'identity' && count ? `<small>${count}</small>` : ''}</button>`).join('');
    body.innerHTML = list.map(entry => entry[4]).join('');
    body.scrollTop = scroll;
    renderHeader();
    renderStatus();
    updateTabs();
    if (focus) {
      const target = typeof focus === 'string' ? body.querySelector(focus) : focus;
      target?.focus({ preventScroll: true });
      target?.closest('.editor-card, .note-row, .editor-section')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function updateTabs() {
    const top = body.getBoundingClientRect().top + 24;
    let current = null;
    for (const element of body.querySelectorAll('.editor-section')) if (element.getBoundingClientRect().top <= top) current = element.id;
    if (body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 4) current = body.querySelector('.editor-section:last-child')?.id;
    current ??= body.querySelector('.editor-section')?.id;
    for (const tab of tabs.querySelectorAll('[data-tab]')) tab.setAttribute('aria-current', String(`editor-${tab.dataset.tab}` === current));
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
      const { uid, field } = error.field ?? {};
      const target = uid === 'name' ? body.querySelector(`[data-name="${field}"]`)
        : uid ? body.querySelector(`[data-item="${uid}"][data-field="${field}"], [data-note="${uid}"], [data-source="${uid}"]`) : null;
      setError(error.message || t`Impossible d’enregistrer cette fiche.`, target);
    } finally {
      if (state) setBusy(false);
    }
  }

  // Typing updates the form without redrawing, so focus and the caret stay put.
  function onInput(event) {
    const target = event.target;
    if (!state || !target.matches('input, textarea')) return;
    if (state.confirming) setConfirm(false);
    target.removeAttribute('aria-invalid');
    if (target.dataset.name) state.form.name[target.dataset.name] = target.value;
    else if (target.hasAttribute('data-confidential')) state.form.confidential = target.checked;
    else if (target.hasAttribute('data-sex')) state.form.sex = target.value;
    else if (target.dataset.note) findNote(target.dataset.note).text = target.value;
    else if (target.dataset.source) findSource(target.dataset.source).text = target.value;
    else if (target.dataset.extra) findExtra(target.dataset.extra).value = target.value;
    else if (target.dataset.item) {
      const item = findItem(target.dataset.item);
      if (target.hasAttribute('data-value')) item.value = target.value;
      else item.fields[target.dataset.field] = target.value;
      if (target.dataset.field === 'DATE') {
        const hint = body.querySelector(`#${CSS.escape(target.id)}-hint`);
        const { text, error, warning } = dateReading(target.value);
        hint.textContent = text;
        hint.className = `field-hint${error ? ' is-error' : warning ? ' is-warning' : ''}`;
      }
      if (target.dataset.field === 'TYPE') body.querySelector(`#title-${CSS.escape(item.uid)}`).textContent = target.value.trim() || item.label;
    }
    renderHeader();
    renderStatus();
  }

  function remove(kind, uid) {
    const { form } = state;
    if (kind === 'note') form.notes = form.notes.filter(note => note.uid !== uid);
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
        return render(`[data-remove="${dataset.remove}"][data-uid="${dataset.uid}"]`);
      }
      state.armed = null;
      remove(dataset.remove, dataset.uid);
      return render();
    }
    state.armed = null;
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
    } else if (event.key === 'Enter' && event.target.matches('input') && !event.defaultPrevented) {
      // Enter in a field should not save half-finished work by surprise.
      event.preventDefault();
    }
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!dialog.querySelector('#editor-suggestions:not([hidden])')) requestClose();
  });
  dialog.addEventListener('close', () => { if (!dialog.open) state = null; });

  return {
    show({ project, id = null, prefill = {}, eyebrow = '', context = '', section = '', existing = false, canHide = true }) {
      const { form, initial } = readPersonForm(project, id, prefill);
      state = { form, initial, snapshot: JSON.stringify(form), picker: null, armed: null, opened: new Set(), busy: false, confirming: false, section, canHide };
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
      const target = section && body.querySelector(`#editor-${section}`);
      if (target) {
        target.scrollIntoView({ block: 'start' });
        target.querySelector('input, textarea, .add-button')?.focus({ preventScroll: true });
      } else body.querySelector('[data-name="given"]').focus();
    },
    /** The section asked for, by the way in or by its tab. */
    section: () => state?.section ?? '',
    dirty: () => Boolean(state && dirty()),
    requestClose,
  };
}
