import { t } from './i18n.js';
import { historyLimit } from './history.js';

// The history of the trees kept on this device. It has its own database, so that a problem here
// never prevents a tree from being saved.
let connection;

function openHistory() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('rameau-history', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('changes', { keyPath: ['tree', 'revision'] });
    request.onsuccess = () => {
      // Let another tab running a newer version upgrade the database.
      request.result.onversionchange = () => {
        request.result.close();
        connection = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(new Error(t`L’historique est indisponible sur cet appareil.`));
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

const ofTree = id => IDBKeyRange.bound([id, 0], [id, Infinity]);

async function run(mode, action) {
  const transaction = (await openHistory()).transaction('changes', mode);
  return new Promise((resolve, reject) => {
    const request = action(transaction.objectStore('changes'));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(new Error(t`L’historique est indisponible sur cet appareil.`));
  });
}

/** Adds the change that led to this revision of a tree, and forgets the oldest ones. */
export function addLocalChange(tree, revision, change) {
  return run('readwrite', store => {
    store.put({ ...change, tree, revision, at: Date.now() });
    const keys = store.getAllKeys(ofTree(tree));
    keys.onsuccess = () => {
      for (const key of keys.result.slice(0, -historyLimit)) store.delete(key);
    };
  });
}

/** Changes of a tree, newest first. */
export async function listLocalChanges(tree) {
  return (await run('readonly', store => store.getAll(ofTree(tree)))).reverse();
}

export async function loadLocalChange(tree, revision) {
  const entry = await run('readonly', store => store.get([tree, revision]));
  if (!entry) throw new Error(t`Cette modification n’est plus dans l’historique.`);
  return entry.records;
}

/** Adds the history of a tree that comes from the old address. */
export function receiveLocalChanges(tree, changes) {
  return run('readwrite', store => { for (const change of changes) store.put({ ...change, tree }); });
}

export function deleteLocalHistory(tree) {
  return run('readwrite', store => store.delete(ofTree(tree)));
}
