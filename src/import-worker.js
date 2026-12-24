import { t } from './i18n.js';
import { reportError } from './error-report.js';
import { loadLanguage } from './language.js';

// The page gives its language as the name of the worker. The other modules write their texts as they load.
const ready = loadLanguage(self.name || 'fr').catch(() => {}).then(() => Promise.all([import('./import-report.js'), import('./import-reader.js'), import('./tree-import.js')]));

self.onmessage = async ({ data: file }) => {
  try {
    const [{ importReport }, { readImport }, { tidyFile }] = await ready;
    const read = await readImport(file);
    const result = { ...read, ...tidyFile(read.project) };
    const issues = importReport(result.project);
    const leftOut = {
      [t`Documents de plus de 10 Mo laissés de côté`]: result.skippedFiles,
      [t`Fichiers d’un format non pris en charge, laissés de côté (Rameau garde les JPEG, PNG, WebP et PDF)`]: result.unsupportedFiles,
      [t`Documents cités par l’arbre mais absents de l’archive`]: result.missingFiles,
    };
    for (const [title, paths = []] of Object.entries(leftOut)) {
      if (paths.length) issues.push({ title, count: paths.length, items: paths.slice(0, 50) });
    }
    self.postMessage({ ...result, issues });
  } catch (error) {
    reportError(error, 'import');
    self.postMessage({ error: error.message || t`Impossible de lire ce fichier.` });
  }
};
