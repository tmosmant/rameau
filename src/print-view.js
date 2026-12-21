import { fanLimit } from './ancestor-chart.js';
import { visibleBranch } from './branch.js';
import { ancestorList, ancestorTreeDrawing, descendantDepth, descendantList, drawingSheets, fanDrawing, pageMargin, papers, planSheets, profileDocument, treeDrawing } from './print.js';
import { ancestorSlots } from './sosa.js';

const kinds = {
  tree: ['network', 'Arbre à l’écran'],
  ancestorTree: ['git-fork', 'Arbre des ancêtres'],
  fan: ['fan', 'Éventail des ancêtres'],
  ancestors: ['list-ordered', 'Liste des ancêtres'],
  descendants: ['list-tree', 'Liste des descendants'],
  profile: ['file-text', 'Fiche'],
};
const drawings = new Set(['tree', 'ancestorTree', 'fan']);
const sheetWord = count => `${count} feuille${count > 1 ? 's' : ''}`;

/**
 * The print window. The browser makes the PDF, from its own print dialog.
 * host: { icon, html, getProject, activePerson, view, sosa, treeName, profile, meta, loadPictures }
 */
export function createPrinting(dialog, host) {
  const { icon, html } = host;
  const body = dialog.querySelector('.print-body');
  const paperRoot = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'print-root' }));
  const pageStyle = document.head.appendChild(document.createElement('style'));
  let kind = 'tree', personId = null, generations = 0, paper = 'A4', size = 'large';
  let drawing = null, candidates = [];

  const project = () => host.getProject();
  const person = () => project().people.get(personId);
  const depth = () => {
    if (kind === 'descendants') return descendantDepth(project(), personId);
    return Math.min(kind === 'fan' ? fanLimit : Infinity, Math.max(...ancestorSlots(project(), personId).map(slot => slot.generation)));
  };
  const counted = () => generations || Infinity;

  function title() {
    const { mode } = host.view();
    return { tree: mode === 'branch' ? `${host.treeName()} · autour de ${project().people.get(host.view().root)?.name ?? ''}` : `${host.treeName()} · arbre complet`,
      ancestorTree: `Ancêtres de ${person()?.name}`, fan: `Ancêtres de ${person()?.name}`, ancestors: `Ancêtres de ${person()?.name}`,
      descendants: `Descendants de ${person()?.name}`, profile: person()?.name }[kind];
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
    if (candidates.length < 2) return `<p class="print-person">Pour <strong>${html(person().name)}</strong>, la personne choisie dans l’arbre.</p>`;
    return `<label class="print-option print-person"><span>Personne</span><select id="print-person">${candidates.map(id =>
      `<option value="${html(id)}"${id === personId ? ' selected' : ''}>${html(project().people.get(id).name)}</option>`).join('')}</select></label>`;
  }

  function optionsMarkup() {
    const select = (id, label, options, value) => `<label class="print-option"><span>${label}</span><select id="${id}">${options.map(([key, text]) =>
      `<option value="${key}"${String(key) === String(value) ? ' selected' : ''}>${html(text)}</option>`).join('')}</select></label>`;
    const parts = [];
    if (!['tree', 'profile'].includes(kind)) {
      const most = depth();
      if (generations >= most) generations = 0;
      parts.push(select('print-generations', 'Générations', [[0, `Toutes (${most})`], ...Array.from({ length: Math.max(0, most - 2) }, (_, index) => [index + 2, index + 2])], generations));
    }
    if (drawings.has(kind)) {
      const count = value => drawingSheets(drawing, planSheets(drawing, paper, value), '').length;
      const choices = [['page', 'Sur une seule feuille']];
      for (const [value, label] of [['small', 'Petits caractères'], ['large', 'Lisible']]) {
        const sheets = count(value);
        if (sheets > 1) choices.push([value, `${label}, ${sheetWord(sheets)} à assembler`]);
      }
      if (!choices.some(([value]) => value === size)) size = choices.at(-1)[0];
      parts.push(select('print-size', 'Taille', choices, size));
    }
    parts.push(select('print-paper', 'Papier', Object.keys(papers).map(value => [value, value]), paper));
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
      box.innerHTML = `<div class="preview-sheets" style="grid-template-columns:repeat(${plan.columns},${width * scale}px);grid-auto-rows:${height * scale}px;gap:${gap}px">${sheets.map(sheet =>
        `<div class="preview-paper" style="grid-column:${sheet.column + 1};grid-row:${sheet.row + 1}"><div style="padding:${pageMargin}mm;transform:scale(${scale})">${sheet.html}</div></div>`).join('')}</div>
        <p>${sheetWord(sheets.length)} ${paper}, ${plan.landscape ? 'paysage' : 'portrait'}${plan.unit < 0.13 ? ' · <strong>texte très petit</strong>' : ''}</p>`;
    } else {
      const width = short * mm;
      const scale = Math.min(room.width / width, room.height / (long * mm));
      box.innerHTML = `<div class="preview-sheets"><div class="preview-paper" style="width:${width * scale}px;height:${long * mm * scale}px"><div style="width:${short}mm;padding:${pageMargin}mm;transform:scale(${scale})">${makeDocument()}</div></div></div><p></p>`;
      host.loadPictures(box);
      const pages = Math.ceil(box.querySelector('.paper-document').offsetHeight / ((long - 2 * pageMargin) * mm));
      box.querySelector(':scope > p').textContent = `${pages > 1 ? 'Environ ' : ''}${sheetWord(pages)} ${paper}${pages > 1 ? ' · première page' : ''}`;
    }
  }

  function render(focus = '') {
    drawing = drawings.has(kind) ? makeDrawing('preview-arc') : null;
    const { mode } = host.view();
    body.innerHTML = `<div class="print-choices">
        <div class="print-kinds" role="radiogroup" aria-label="Que faut-il imprimer ?">${Object.entries(kinds).filter(([value]) => value === 'tree' || person()).map(([value, [symbol, label]]) =>
    `<label><input type="radio" name="print-kind" value="${value}"${value === kind ? ' checked' : ''}><span>${icon(symbol)} ${value === 'tree' ? mode === 'branch' ? 'Vue centrée' : 'Arbre complet' : label}</span></label>`).join('')}</div>
        ${kind === 'tree' ? '' : `${personMarkup()}`}
        <div class="print-options">${optionsMarkup()}</div>
      </div><div class="print-preview" aria-label="Aperçu"></div>`;
    preview();
    if (focus) body.querySelector(focus)?.focus();
  }

  /** Hands a document to the browser's print dialog, which also saves it as a PDF. */
  async function print(content, { landscape = false, sheet = 'A4', fileName } = {}) {
    paperRoot.innerHTML = content;
    document.body.classList.add('has-paper');
    pageStyle.textContent = `@page { size: ${sheet} ${landscape ? 'landscape' : 'portrait'}; margin: ${pageMargin}mm; }`;
    await host.loadPictures(paperRoot);
    const before = document.title;
    // Browsers suggest the title of the page as the name of the PDF.
    document.title = fileName.replace(/[\\/:*?"<>|]/g, '-');
    window.addEventListener('afterprint', () => { document.title = before; }, { once: true });
    window.print();
  }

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
    if (!event.target.closest('[data-print]')) return;
    if (!drawings.has(kind)) return print(makeDocument(), { sheet: paper, fileName: title() });
    const paperDrawing = makeDrawing('paper-arc');
    const plan = planSheets(paperDrawing, paper, size);
    print(drawingSheets(paperDrawing, plan, title()).map(sheet => sheet.html).join(''), { landscape: plan.landscape, sheet: paper, fileName: title() });
  });

  return {
    open(next = null) {
      const { mode, chart, root } = host.view();
      const active = host.activePerson();
      candidates = mode === 'ancestors' && !next && active !== root ? [root, active] : [active];
      [personId] = candidates;
      kind = next ?? (mode === 'ancestors' ? chart === 'fan' ? 'fan' : 'ancestorTree' : 'tree');
      generations = mode === 'ancestors' && !next ? host.view().generations : 0;
      size = kind === 'fan' ? 'page' : 'large';
      if (!dialog.open) dialog.showModal();
      render('[name="print-kind"]:checked');
    },
    print,
    close() { if (dialog.open) dialog.close(); },
  };
}
