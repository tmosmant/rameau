// Installing Rameau as an application, and the service worker that makes it open offline.

import { t } from './i18n.js';

let installEvent = null;
let changed = () => {};

export const appInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const onInstallChange = listener => { changed = listener; };

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installEvent = event;
  changed();
});
window.addEventListener('appinstalled', () => {
  installEvent = null;
  changed();
});

/** What to tell the visitor, since only some browsers let a page offer the installation itself. */
export function installHint() {
  const text = t`Installé, Rameau a son icône et sa propre fenêtre, et s’ouvre même sans internet.`;
  if (installEvent) return { text, button: true };
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return {
    text: apple ? t`${text} Pour l’installer : bouton Partager, puis « Sur l’écran d’accueil ».`
      : t`${text} Pour l’installer, cherche « Installer » dans le menu du navigateur (Chrome, Edge, Safari).`,
    button: false,
  };
}

export async function promptInstall() {
  const event = installEvent;
  if (!event) return;
  // The browser accepts a single prompt per event.
  installEvent = null;
  await event.prompt();
  changed();
}

export function startServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => { /* Rameau works without it. */ });
}
