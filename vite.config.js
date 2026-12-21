import { defineConfig } from 'vite';
import { serviceWorker } from './build/service-worker.js';

export default defineConfig({ plugins: [serviceWorker()] });
