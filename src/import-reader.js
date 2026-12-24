import { t } from './i18n.js';
import { maxGedcomBytes, readGedcom } from './gedcom.js';
import { adoptFiles, fileExtension, maxFileBytes, mediaTypes, missingPaths, storedName } from './media.js';
import { isZip, readZip } from './zip.js';

const maxArchiveBytes = 256 * 1024 * 1024;

// What systems slip into archives on their own.
const systemFile = /(?:^|\/)(?:__MACOSX\/|\.|thumbs\.db$|desktop\.ini$)/i;

/** GEDZIP names its tree gedcom.ged; other archives may use any name, possibly inside a folder. */
function findGedcom(entries) {
  const depth = entry => entry.path.split('/').length;
  return entries.find(entry => entry.path === 'gedcom.ged')
    ?? entries.filter(entry => /\.ged(?:com)?$/i.test(entry.path)).sort((a, b) => depth(a) - depth(b))[0];
}

/** Reads a GEDCOM or a GEDZIP, with limits on both compressed and extracted data. */
export async function readImport(file) {
  const files = new Map();
  if (!isZip(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) return { project: await readGedcom(file), files };
  if (file.size > maxArchiveBytes) throw new Error(t`Cette archive dépasse 256 Mio.`);
  const entries = readZip(new Uint8Array(await file.arrayBuffer())).filter(entry => !systemFile.test(entry.path));
  const gedcom = findGedcom(entries);
  if (!gedcom) throw new Error(t`Cette archive ne contient pas de fichier GEDCOM (.ged).`);
  if (gedcom.size > maxGedcomBytes) throw new Error(t`Le fichier GEDCOM dans cette archive dépasse 32 Mio.`);
  const project = await readGedcom(new Blob([await gedcom.read()]));
  const supplied = new Map();
  let extracted = gedcom.size;
  const skippedFiles = [];
  const unsupportedFiles = [];
  for (const entry of entries) {
    if (entry === gedcom) continue;
    if (entry.size > maxFileBytes) {
      skippedFiles.push(entry.path);
      continue;
    }
    extracted += entry.size;
    if (extracted > maxArchiveBytes) throw new Error(t`Le contenu décompressé de cette archive dépasse 256 Mio.`);
    const bytes = await entry.read();
    const extension = fileExtension(bytes);
    if (extension) supplied.set(entry.path, { extension, bytes });
    else unsupportedFiles.push(entry.path);
  }
  // The names Rameau had given to the files of its own archives, to recognise those a tree already has.
  const earlierNames = new Map();
  for (const [path, name] of adoptFiles(project, supplied)) {
    const earlier = storedName(path);
    if (earlier) earlierNames.set(name, earlier);
    const { bytes, extension } = supplied.get(path);
    files.set(name, new Blob([bytes], { type: mediaTypes[extension] }));
  }
  const missingFiles = missingPaths(project, entries.map(entry => entry.path));
  return { project, files, earlierNames, skippedFiles, unsupportedFiles, missingFiles };
}
