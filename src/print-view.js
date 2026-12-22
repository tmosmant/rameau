import { t, tn } from './i18n.js';
import { fanLimit } from './ancestor-chart.js';
import { visibleBranch } from './branch.js';
import { setMarkup } from './markup.js';
import { ancestorList, ancestorTreeDrawing, descendantDepth, descendantList, drawingSheets, fanDrawing, pageMargin, papers, planSheets, profileDocument, treeDrawing } from './print.js';
import { ancestorSlots } from './sosa.js';

const kinds = {
  tree: ['network', t`Arbre à l’écran`],
  ancestorTree: ['git-fork', t`Arbre des ancêtres`],
  fan: ['fan', t`Éventail des ancêtres`],
  ancestors: ['list-ordered', t`Liste des ancêtres`],
  descendants: ['list-tree', t`Liste des descendants`],
  profile: ['file-text', t`Fiche`],
};
const drawings = new Set(['tree', 'ancestorTree', 'fan']);
const sheetWord = count => tn(count, '{n} feuille', '{n} feuilles');

/**
 * Printing, without a button: Ctrl+P (or Cmd+P) opens the window that offers the choices, and the browser's own
 * print command, which a page cannot stop, prints what is on screen. The browser also makes the PDF.
 * host: { icon, html, getProject, activePerson, view, sosa, treeName, profile, meta, loadPictures, onScreen, changed }
 * onScreen() tells what is open: { blocked } when there is nothing to print, { document } for a ready-made one, { kind }.
 */
export function createPrinting(dialog, host) {
  const { icon, html } = host;
  const body = dialog.querySelector('.print-body');
  const paperRoot = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'print-root' }));
  // A constructed sheet: the site's Content-Security-Policy refuses the text of a style element.
  const pageStyle = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageStyle];
  let kind = 'tree', personId = null, generations = 0, paper = 'A4', size = 'large';
  let drawing = null, candidates = [], prepared = false;

  const project = () => host.getProject();
  const person = () => project().people.get(personId);
  const depth = () => {
    if (kind === 'descendants') return descendantDepth(project(), personId);
    return Math.min(kind === 'fan' ? fanLimit : Infinity, Math.max(...ancestorSlots(project(), personId).map(slot => slot.generation)));
  };
  const counted = () => generations || Infinity;

  function title() {
    const { mode } = host.view();
    return { tree: mode === 'branch' ? t`${host.treeName()} · autour de ${project().people.get(host.view().root)?.name ?? ''}` : t`${host.treeName()} · arbre complet`,
      ancestorTree: t`Ancêtres de ${person()?.name}`, fan: t`Ancêtres de ${person()?.name}`, ancestors: t`Ancêtres de ${person()?.name}`,
      descendants: t`Descendants de ${person()?.name}`, profile: person()?.name }[kind];
  }
  function makeDrawing(key) {
    if (kind === 'fan') return fanDrawing(project(), personId, counted(), key);
    if (kind === 'ancestorTree') return ancestorTreeDrawing(project(), personId, counted());
    const { mode, visible } = host.view();
    return treeDrawing(project(), mode === 'branch' ? visibleBranch(project(), visible) : project(), host.sosa());
  }
  function makeDocument() {
    if (kind === 'ancestors') return ancestorList(project(), personId, counted());
    if (kind === 'descendants') return descendantList(project(), personId, counted());
    return profileDocument(person(), host.meta(person()), host.profile(person()));
  }

  /** In the ancestors view, both the root of the chart and the person last opened can be meant. */
  function personMarkup() {
    if (candidates.length < 2) return `<p class="print-person">${t`Pour`} <strong>${html(person().name)}</strong>, ${t`la personne choisie dans l’arbre.`}</p>`;
    return `<label class="print-option print-person"><span>${t`Personne`}</span><select id="print-person">${candidates.map(id =>
      `<option value="${html(id)}"${id === personId ? ' selected' : ''}>${html(project().people.get(id).name)}</option>`).join('')}</select></label>`;
  }

  function optionsMarkup() {
    const select = (id, label, options, value) => `<label class="print-option"><span>${label}</span><select id="${id}">${options.map(([key, text]) =>
      `<option value="${key}"${String(key) === String(value) ? ' selected' : ''}>${html(text)}</option>`).join('')}</select></label>`;
    const parts = [];
    if (!['tree', 'profile'].includes(kind)) {
      const most = depth();
      if (generations >= most) generations = 0;
      parts.push(select('print-generations', t`Générations`, [[0, t`Toutes (${most})`], ...Array.from({ length: Math.max(0, most - 2) }, (_, index) => [index + 2, index + 2])], generations));
    }
    if (drawings.has(kind)) {
      const count = value => drawingSheets(drawing, planSheets(drawing, paper, value), '').length;
      const choices = [['page', t`Sur une seule feuille`]];
      for (const [value, label] of [['small', t`Petits caractères`], ['large', t`Lisible`]]) {
        const sheets = count(value);
        if (sheets > 1) choices.push([value, t`${label}, ${sheetWord(sheets)} à assembler`]);
      }
      if (!choices.some(([value]) => value === size)) size = choices.at(-1)[0];
      parts.push(select('print-size', t`Taille|impression`, choices, size));
    }
    parts.push(select('print-paper', t`Papier`, Object.keys(papers).map(value => [value, value]), paper));
    return parts.join('');
  }

  function preview() {
    const box = body.querySelector('.print-preview');
    const room = { width: box.clientWidth - 24, height: Math.max(180, box.clientHeight - 58) };
    const [short, long] = papers[paper];
    const mm = 96 / 25.4;
    if (drawings.has(kind)) {
      const plan = planSheets(drawing, paper, size);
      const sheets = drawingSheets(drawing, plan, title());
      const [width, height] = (plan.landscape ? [long, short] : [short, long]).map(value => value * mm);
      const gap = 6;
      const scale = Math.min((room.width - gap * (plan.columns - 1)) / (plan.columns * width), (room.height - gap * (plan.rows - 1)) / (plan.rows * height));
      setMarkup(box, `<div class="preview-sheets" data-style="grid-template-columns:repeat(${plan.columns},${width * scale}px);grid-auto-rows:${height * scale}px;gap:${gap}px">${sheets.map(sheet =>
        `<div class="preview-paper" data-style="grid-column:${sheet.column + 1};grid-row:${sheet.row + 1}"><div data-style="padding:${pageMargin}mm;transform:scale(${scale})">${sheet.html}</div></div>`).join('')}</div>
        <p>${sheetWord(sheets.length)} ${paper}, ${plan.landscape ? t`paysage` : t`portrait`}${plan.unit < 0.13 ? ` · <strong>${t`texte très petit`}</strong>` : ''}</p>`);
    } else {
      const width = short * mm;
      const scale = Math.min(room.width / width, room.height / (long * mm));
      setMarkup(box, `<div class="preview-sheets"><div class="preview-paper" data-style="width:${width * scale}px;height:${long * mm * scale}px"><div data-style="width:${short}mm;padding:${pageMargin}mm;transform:scale(${scale})">${makeDocument()}</div></div></div><p></p>`);
      host.loadPictures(box);
      const pages = Math.ceil(box.querySelector('.paper-document').offsetHeight / ((long - 2 * pageMargin) * mm));
      box.querySelector(':scope > p').textContent = pages > 1 ? t`Environ ${sheetWord(pages)} ${paper} · première page` : `${sheetWord(pages)} ${paper}`;
    }
  }

  function render(focus = '') {
    drawing = drawings.has(kind) ? makeDrawing('preview-arc') : null;
    const { mode } = host.view();
    body.innerHTML = `<div class="print-choices">
        <div class="print-kinds" role="radiogroup" aria-label="${t`Que faut-il imprimer ?`}">${Object.entries(kinds).filter(([value]) => value === 'tree' || person()).map(([value, [symbol, label]]) =>
    `<label><input type="radio" name="print-kind" value="${value}"${value === kind ? ' checked' : ''}><span>${icon(symbol)} ${value === 'tree' ? mode === 'branch' ? t`Proches` : t`Tout l’arbre` : label}</span></label>`).join('')}</div>
        ${kind === 'tree' ? '' : `${personMarkup()}`}
        <div class="print-options">${optionsMarkup()}</div>
      </div><div class="print-preview" aria-label="${t`Aperçu`}"></div>`;
    preview();
    host.changed();
    if (focus) body.querySelector(focus)?.focus();
  }

  /** Puts a document on the paper that the browser prints. */
  function lay({ content, landscape = false, sheet = 'A4', fileName }) {
    setMarkup(paperRoot, content);
    document.body.classList.add('has-paper');
    pageStyle.replaceSync(`@page { size: ${sheet} ${landscape ? 'landscape' : 'portrait'}; margin: ${pageMargin}mm; }`);
    const before = document.title;
    // Browsers suggest the title of the page as the name of the PDF.
    document.title = fileName.replace(/[\\/:*?"<>|]/g, '-');
    window.addEventListener('afterprint', () => { document.title = before; }, { once: true });
    return host.loadPictures(paperRoot);
  }
  /** The document chosen in the window. */
  function chosen() {
    if (!drawings.has(kind)) return { content: makeDocument(), sheet: paper, fileName: title() };
    const paperDrawing = makeDrawing('paper-arc');
    const plan = planSheets(paperDrawing, paper, size);
    return { content: drawingSheets(paperDrawing, plan, title()).map(sheet => sheet.html).join(''), landscape: plan.landscape, sheet: paper, fileName: title() };
  }
  async function print(request) {
    prepared = true;
    await lay(request);
    window.print();
  }

  /** Starts from what is on screen. */
  function choose(next) {
    const { mode, chart, root } = host.view();
    const active = host.activePerson();
    candidates = mode === 'ancestors' && !next && active !== root ? [root, active] : [active];
    [personId] = candidates;
    kind = next ?? (mode === 'ancestors' ? chart === 'fan' ? 'fan' : 'ancestorTree' : 'tree');
    generations = mode === 'ancestors' && !next ? host.view().generations : 0;
    size = kind === 'fan' ? 'page' : 'large';
  }

  /** Opens the window, on a given document when the address asks for one. */
  function open({ kind: next = null, id = null, generations: count = 0, paper: sheet } = {}) {
    choose(next);
    if (id && project().people.has(id)) {
      personId = id;
      candidates = [...new Set([id, ...candidates])];
    }
    if (count) generations = count;
    if (sheet) paper = sheet;
    dialog.showModal();
    render('[name="print-kind"]:checked');
  }

  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'p') return;
    const { blocked, document: ready, kind: next = null } = host.onScreen();
    if (blocked) return;
    event.preventDefault();
    if (event.repeat || dialog.open) return;
    if (ready) return void print(ready);
    open({ kind: next });
  });
  // Printing started from the menu of the browser: there is no time left to ask anything.
  window.addEventListener('beforeprint', () => {
    if (prepared) return void (prepared = false);
    const { blocked, document: ready, kind: next = null } = host.onScreen();
    if (blocked) return document.body.classList.remove('has-paper');
    if (dialog.open) return void lay(chosen());
    if (ready) return void lay(ready);
    choose(next);
    size = 'page';
    lay(chosen());
  });

  body.addEventListener('change', event => {
    const { id, name: field, value } = event.target;
    if (field === 'print-kind') {
      kind = value;
      size = kind === 'fan' ? 'page' : 'large';
    }
    if (id === 'print-generations') generations = Number(value);
    if (id === 'print-person') personId = value;
    if (id === 'print-size') size = value;
    if (id === 'print-paper') paper = value;
    render(field ? '[name="print-kind"]:checked' : `#${id}`);
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('[data-close]')) return dialog.close();
    if (event.target.closest('[data-print]')) print(chosen());
  });

  return {
    open,
    route: () => ({ name: 'print', kind, id: kind === 'tree' ? null : personId, generations, paper }),
    close() { if (dialog.open) dialog.close(); },
  };
}
