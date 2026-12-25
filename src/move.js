// Rameau moved from rameau.mosmant.fr to rameau.org. What a browser keeps belongs to the address it was made at:
// the trees saved without an account would be lost to a plain redirect. So the old address first looks for some.
// Without any, it sends the visitor on. Otherwise it opens /transfert at the new address, in a window,
// and hands the trees over with their files and history. The originals stay where they are.
import { t } from './i18n.js';
import { reportError } from './error-report.js';
import { listLocalTrees, loadLocalTree, receiveLocalTree } from './local-trees.js';
import { listLocalChanges, receiveLocalChanges } from './local-history.js';
import { listFiles, readFile, writeFile } from './media-store.js';

export const oldAddress = 'https://rameau.mosmant.fr';
export const newAddress = 'https://rameau.org';
export const receivingPath = '/transfert';

const movedKey = 'rameau-moved';
const patience = 20_000;
const ownSettings = new Set(['rameau-account', movedKey]);
const forever = new Promise(() => {});

/** Trees not handed over yet, or changed since. */
export const leftBehind = (trees, movedAt) => trees.filter(tree => !(tree.updatedAt <= movedAt));

/** Where a tree goes: its own id, or a new one when the new address has another version of it. Null: already there. */
export function placeFor(tree, existing, newId = () => crypto.randomUUID()) {
  if (!existing) return { id: tree.id, name: tree.name };
  if (existing.revision === tree.revision && existing.updatedAt === tree.updatedAt) return null;
  return { id: newId(), name: t`${tree.name} (ancienne adresse)` };
}

function settings() {
  return Object.fromEntries(Object.keys(localStorage)
    .filter(key => /^(?:rameau|geneal)-/.test(key) && !ownSettings.has(key))
    .map(key => [key, localStorage.getItem(key)]));
}

/** Runs before the application, and only ends when it may start: a page busy with the move never does. */
export async function settleAddress(icon) {
  if (location.origin === newAddress && location.pathname === receivingPath) {
    document.body.classList.add('starting');
    if (!window.opener) {
      location.replace('/');
      return forever;
    }
    receive(showPage(icon, t`Transfert de tes arbres`, t`Laisse cette fenêtre ouverte, elle se ferme toute seule.`));
    return forever;
  }
  // Offline, the new address may not open: stay on what this device has.
  if (location.hostname !== new URL(oldAddress).hostname || !navigator.onLine) return;
  const path = location.pathname + location.search + location.hash;
  const target = newAddress + path;
  document.body.classList.add('starting');
  // The trees kept over HTTPS cannot be seen from HTTP: look for them there first.
  if (location.protocol === 'http:') {
    location.replace(oldAddress + path);
    return forever;
  }
  let trees;
  try {
    trees = leftBehind(await listLocalTrees(), Number(localStorage.getItem(movedKey)));
  } catch {
    trees = []; // Without storage, nothing can have been kept here.
  }
  if (!trees.length) {
    location.replace(target);
    return forever;
  }
  await offer(icon, trees, target);
}

function showPage(icon, title, text) {
  const page = document.createElement('section');
  page.className = 'home move';
  page.innerHTML = `<div class="move-words">
    <div class="brand"><div class="brand-icon">${icon('sprout')}</div><span>Rameau<span class="brand-dot">.</span></span></div>
    <h1></h1><p class="home-lead"></p><ul hidden></ul>
    <p class="home-notice" role="status" hidden></p><div class="home-actions"></div></div>`;
  page.querySelector('h1').textContent = title;
  page.querySelector('.home-lead').textContent = text;
  document.querySelector('#app').append(page);
  document.title = `${title} · Rameau`;
  const status = page.querySelector('.home-notice');
  return {
    page,
    say(message) {
      status.textContent = message;
      status.hidden = !message;
    },
  };
}

function offer(icon, trees, target) {
  const one = trees.length === 1;
  const { page, say } = showPage(icon, t`Rameau a déménagé sur rameau.org`, one
    ? t`Un arbre est enregistré dans ce navigateur, à l’ancienne adresse. Transfère-le pour le retrouver sur rameau.org, avec ses photos et son historique.`
    : t`Ces arbres sont enregistrés dans ce navigateur, à l’ancienne adresse. Transfère-les pour les retrouver sur rameau.org, avec leurs photos et leur historique.`);
  const list = page.querySelector('ul');
  list.hidden = false;
  list.append(...trees.map(tree => Object.assign(document.createElement('li'), { textContent: tree.name })));
  const button = (className, text) => Object.assign(document.createElement('button'), { type: 'button', className, textContent: text });
  const go = button('home-main', one ? t`Transférer mon arbre` : t`Transférer mes arbres`);
  const stay = button('home-plain', t`Rester ici pour cette fois`);
  page.querySelector('.home-actions').append(go, stay);
  go.focus();
  return new Promise(resolve => {
    stay.addEventListener('click', () => {
      page.remove();
      resolve();
    });
    go.addEventListener('click', async () => {
      go.disabled = stay.disabled = true;
      // Changes made from here on, in another tab, would still be to hand over.
      const startedAt = Date.now();
      try {
        await send(trees, say);
        localStorage.setItem(movedKey, startedAt);
        location.replace(target);
      } catch (error) {
        reportError(error, 'move');
        say(t`${error.message} Rien n’est perdu : tes arbres sont toujours ici.`);
        go.disabled = stay.disabled = false;
      }
    });
  });
}

/** Opens the new address and waits for its answer to each message: one tree or one file at a time, to spare the memory. */
async function send(trees, say) {
  const target = window.open(newAddress + receivingPath, 'rameau-transfert', 'popup,width=520,height=420');
  if (!target) throw new Error(t`Le navigateur a bloqué la fenêtre de rameau.org. Autorise-la, puis réessaie.`);
  let answer = () => {};
  const listen = event => {
    if (event.source === target && event.origin === newAddress) answer(event.data);
  };
  window.addEventListener('message', listen);
  const heard = () => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(t`rameau.org ne répond pas. Réessaie dans un instant.`)), patience);
    answer = data => {
      clearTimeout(timer);
      if (data?.error) reject(new Error(data.error));
      else resolve(data);
    };
  });
  const tell = (message, transfer = []) => {
    const reply = heard();
    target.postMessage(message, newAddress, transfer);
    return reply;
  };
  try {
    say(t`Ouverture de rameau.org…`);
    await heard();
    for (const { id, name } of trees) {
      say(t`Transfert de « ${name} »…`);
      const { tree, roots } = await loadLocalTree(id);
      const { place } = await tell({ step: 'place', tree });
      if (!place) continue;
      for (const file of await listFiles(id)) {
        const blob = await readFile(id, file);
        if (!blob) continue;
        const bytes = await blob.arrayBuffer();
        await tell({ step: 'file', tree: place.id, name: file, type: blob.type, bytes }, [bytes]);
      }
      const changes = await listLocalChanges(id).catch(() => []);
      // The tree comes last: once it shows at the new address, it is complete.
      await tell({ step: 'tree', tree: { ...tree, ...place }, from: id, roots, changes });
    }
    await tell({ step: 'settings', settings: settings() });
  } finally {
    window.removeEventListener('message', listen);
    target.close();
  }
}

function receive({ say }) {
  const opener = window.opener;
  const ids = new Map();
  const steps = {
    async place({ tree }) {
      const place = placeFor(tree, (await listLocalTrees()).find(({ id }) => id === tree.id));
      if (place) say(t`Réception de « ${tree.name} »…`);
      return { place };
    },
    file: ({ tree, name, type, bytes }) => writeFile(tree, name, new Blob([bytes], { type })),
    async tree({ tree, from, roots, changes }) {
      await receiveLocalChanges(tree.id, changes).catch(() => { /* The tree matters more than its history. */ });
      await receiveLocalTree(tree, roots);
      ids.set(from, tree.id);
    },
    settings({ settings }) {
      for (const [key, value] of Object.entries(settings)) {
        const [name, id] = key.split(/:(.*)/s);
        const here = ids.has(id) ? `${name}:${ids.get(id)}` : key;
        if (localStorage.getItem(here) === null) localStorage.setItem(here, value);
      }
    },
  };
  window.addEventListener('message', async event => {
    if (event.source !== opener || event.origin !== oldAddress || !Object.hasOwn(steps, event.data?.step)) return;
    let reply;
    try {
      reply = { done: true, ...await steps[event.data.step](event.data) };
    } catch (error) {
      reportError(error, 'move');
      reply = { error: error.message || t`Le transfert a échoué.` };
    }
    opener.postMessage(reply, oldAddress);
  });
  opener.postMessage({ done: true }, oldAddress);
}
