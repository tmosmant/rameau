import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // Two pages: the app and the sign-in page (/connexion).
    rollupOptions: { input: { main: 'index.html', connexion: 'connexion.html' } },
  },
});
