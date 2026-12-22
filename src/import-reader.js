import { maxGedcomBytes, readGedcom } from './gedcom.js';
import { adoptFiles, fileExtension, maxFileBytes, mediaTypes } from './media.js';
import { isZip, readZip } from './zip.js';

const maxArchiveBytes = 256 * 1024 * 1024;

/** Reads a GEDCOM or a GEDZIP, with limits on both compressed and extracted data. */
export async function readImport(file) {
  const files = new Map();
  if (!isZip(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) return { project: await readGedcom(file), files };
  if (file.size > maxArchiveBytes) throw new Error('Cette archive dépasse 256 Mio.');
  const entries = readZip(new Uint8Array(await file.arrayBuffer()));
  const gedcom = entries.find(entry => /\.ged(?:com)?$/i.test(entry.path));
  if (!gedcom) throw new Error('Cette archive ne contient pas de fichier GEDCOM (.ged).');
  if (gedcom.size > maxGedcomBytes) throw new Error('Le fichier GEDCOM dans cette archive dépasse 32 Mio.');
  const project = await readGedcom(new Blob([await gedcom.read()]));
  const supplied = new Map();
  let extracted = gedcom.size;
  const skippedFiles = [];
  for (const entry of entries) {
    if (entry === gedcom) continue;
    if (entry.size > maxFileBytes) {
      skippedFiles.push(entry.path);
      continue;
    }
    extracted += entry.size;
    if (extracted > maxArchiveBytes) throw new Error('Le contenu décompressé de cette archive dépasse 256 Mio.');
    const bytes = await entry.read();
    const extension = fileExtension(bytes);
    if (extension) supplied.set(entry.path, { extension, bytes });
  }
  for (const [path, name] of adoptFiles(project, supplied)) {
    const { bytes, extension } = supplied.get(path);
    files.set(name, new Blob([bytes], { type: mediaTypes[extension] }));
  }
  return { project, files, skippedFiles };
}
