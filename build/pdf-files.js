import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../node_modules/pdfjs-dist/', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));

/** Publishes the decoders and fonts that pdf.js loads by name when a PDF needs them. */
export function pdfFiles() {
  return {
    name: 'rameau-pdf-files',
    apply: 'build',
    generateBundle() {
      const wanted = [...readdirSync(new URL('wasm/', root)).filter(name => name.endsWith('_nowasm_fallback.js')).map(name => `wasm/${name}`),
        ...readdirSync(new URL('standard_fonts/', root)).map(name => `standard_fonts/${name}`)];
      for (const name of wanted) this.emitFile({ type: 'asset', fileName: `assets/pdfjs-${version}/${name}`, source: readFileSync(new URL(name, root)) });
    },
  };
}
