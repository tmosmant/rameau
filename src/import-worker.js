import { importReport } from './import-report.js';
import { readImport } from './import-reader.js';

self.onmessage = async ({ data: file }) => {
  try {
    const result = await readImport(file);
    const issues = importReport(result.project);
    const leftOut = {
      'Documents de plus de 10 Mo laissés de côté': result.skippedFiles,
      'Fichiers d’un format non pris en charge, laissés de côté (Rameau garde les JPEG, PNG, WebP et PDF)': result.unsupportedFiles,
      'Documents cités par l’arbre mais absents de l’archive': result.missingFiles,
    };
    for (const [title, paths = []] of Object.entries(leftOut)) {
      if (paths.length) issues.push({ title, count: paths.length, items: paths.slice(0, 50) });
    }
    self.postMessage({ ...result, issues });
  } catch (error) {
    self.postMessage({ error: error.message || 'Impossible de lire ce fichier.' });
  }
};
