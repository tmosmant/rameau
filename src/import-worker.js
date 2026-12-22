import { importReport } from './import-report.js';
import { readImport } from './import-reader.js';

self.onmessage = async ({ data: file }) => {
  try {
    const result = await readImport(file);
    const issues = importReport(result.project);
    const { skippedFiles = [] } = result;
    if (skippedFiles.length) {
      issues.push({ title: 'Documents de plus de 10 Mo laissés de côté', count: skippedFiles.length, items: skippedFiles.slice(0, 50) });
    }
    self.postMessage({ ...result, issues });
  } catch (error) {
    self.postMessage({ error: error.message || 'Impossible de lire ce fichier.' });
  }
};
