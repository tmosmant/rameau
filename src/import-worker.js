import { importReport } from './import-report.js';
import { readImport } from './import-reader.js';

self.onmessage = async ({ data: file }) => {
  try {
    const result = await readImport(file);
    const issues = importReport(result.project);
    if (result.skippedFiles) {
      issues.push({ title: 'Documents de plus de 10 Mo laissés de côté', count: result.skippedFiles, items: [] });
    }
    self.postMessage({ ...result, issues });
  } catch (error) {
    self.postMessage({ error: error.message || 'Impossible de lire ce fichier.' });
  }
};
