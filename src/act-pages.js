import { t } from './i18n.js';
import { reportError } from './error-report.js';
import { findGutter, isWide } from './gutter.js';

// Turns the dropped files into page images that the reader model accepts, all in the browser.

export const maxPages = 4;
const longestSide = 2200;
const pdfFiles = version => import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : `/assets/pdfjs-${version}/`;

/** The part of a drawing between two positions of its width, as a page: { src, side }. */
function toPage(source, width, height, from = 0, to = 1, side = '') {
  const part = width * (to - from);
  const scale = Math.min(1, longestSide / Math.max(part, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(part * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, width * from, 0, part, height, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL('image/jpeg', 0.85), side, wide: isWide(width, height) };
}

function gutterOf(source, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = Math.max(1, Math.round(height * 900 / width));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const grey = new Float32Array(canvas.width * canvas.height);
  for (let index = 0; index < grey.length; index++) grey[index] = data[index * 4] * 0.3 + data[index * 4 + 1] * 0.59 + data[index * 4 + 2] * 0.11;
  return findGutter(grey, canvas.width, canvas.height);
}

/** One page, or two when the picture shows an open book. split: 'auto', 'always' or 'never'. */
function toPages(source, width, height, split) {
  const gutter = split === 'never' || !isWide(width, height) ? null : gutterOf(source, width, height) ?? (split === 'always' ? 0.5 : null);
  if (gutter === null) return [toPage(source, width, height)];
  // A little of the other page on each side: a slanted fold does not cut the ends of the lines.
  const margin = 0.012;
  return [toPage(source, width, height, 0, gutter + margin, 'gauche'), toPage(source, width, height, gutter - margin, 1, 'droite')];
}

async function pdfPages(file, room, split) {
  // Loaded only when a PDF is dropped. The « legacy » build also runs on older browsers.
  const [pdf, { default: workerSrc }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = workerSrc;
  // The Content-Security-Policy forbids WebAssembly: scans in JPEG 2000 or JBIG2 use the JavaScript decoders.
  const task = pdf.getDocument({
    data: await file.arrayBuffer(), useWasm: false, isEvalSupported: false,
    wasmUrl: `${pdfFiles(pdf.version)}wasm/`, standardFontDataUrl: `${pdfFiles(pdf.version)}standard_fonts/`,
  });
  try {
    const book = await task.promise;
    const pages = [];
    let total = 0;
    for (let number = 1; number <= book.numPages; number++) {
      if (pages.length >= room) {
        total++;
        continue;
      }
      const page = await book.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: longestSide * (isWide(width, height) ? 1.5 : 1) / Math.max(width, height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const found = toPages(canvas, canvas.width, canvas.height, split);
      pages.push(...found);
      total += found.length;
    }
    return { pages, total };
  } finally {
    task.destroy();
  }
}

/**
 * Reads photos and PDFs, in order: { pages: [{ src: data URL, side: 'gauche' | 'droite' | '', wide }], skipped: number of pages left out }.
 * wide: the picture may show two pages.
 */
export async function readPages(files, split = 'auto') {
  const pages = [];
  let total = 0;
  for (const file of files) {
    const room = Math.max(0, maxPages - pages.length);
    const isPdf = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer()) === '%PDF-';
    if (isPdf) {
      let result;
      try {
        result = await pdfPages(file, room, split);
      } catch (error) {
        reportError(error, 'act');
        console.error(error);
        throw new Error(t`« ${file.name} » n’a pas pu être ouvert. S’il est protégé, dépose plutôt une capture de la page.`);
      }
      pages.push(...result.pages);
      total += result.total;
      continue;
    }
    if (!room) {
      total++;
      continue;
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error(t`« ${file.name} » n’est pas lisible par ce navigateur. Dépose une photo JPEG ou PNG, ou un PDF.`);
    }
    const found = toPages(bitmap, bitmap.width, bitmap.height, split);
    pages.push(...found);
    total += found.length;
    bitmap.close();
  }
  return { pages: pages.slice(0, maxPages), skipped: Math.max(0, total - maxPages) };
}
