// Turns the dropped files into page images that the reader model accepts, all in the browser.

export const maxPages = 3;
const longestSide = 2200;
const pdfFiles = version => import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : `/assets/pdfjs-${version}/`;

function toImage(source, width, height) {
  const scale = Math.min(1, longestSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function pdfPages(file, room) {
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
    const images = [];
    for (let number = 1; number <= Math.min(book.numPages, room); number++) {
      const page = await book.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: longestSide / Math.max(width, height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      images.push(toImage(canvas, canvas.width, canvas.height));
    }
    return { images, total: book.numPages };
  } finally {
    task.destroy();
  }
}

/** Reads photos and PDFs, in order: { images: [data URL], skipped: number of pages left out }. */
export async function readPages(files) {
  const images = [];
  let total = 0;
  for (const file of files) {
    const room = maxPages - images.length;
    const isPdf = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer()) === '%PDF-';
    if (isPdf) {
      let result;
      try {
        result = await pdfPages(file, room);
      } catch (error) {
        console.error(error);
        throw new Error(`« ${file.name} » n’a pas pu être ouvert. S’il est protégé, dépose plutôt une capture de la page.`);
      }
      images.push(...result.images);
      total += result.total;
      continue;
    }
    total++;
    if (!room) continue;
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error(`« ${file.name} » n’est pas lisible par ce navigateur. Dépose une photo JPEG ou PNG, ou un PDF.`);
    }
    images.push(toImage(bitmap, bitmap.width, bitmap.height));
    bitmap.close();
  }
  return { images, skipped: total - images.length };
}
