// Files kept in this browser: those of local trees, and copies of online trees for offline use.
// They have their own database, so that a tab still open on an older version never blocks an upgrade.
import { t } from './i18n.js';
import { isCloudId } from './cloud-id.js';

let connection;

function openStorage() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('rameau-media', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('files'); // [tree, name] → Blob
      request.result.createObjectStore('trees', { keyPath: 'id' }); // Online trees: { id, tree, gedcom }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        connection = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(new Error(t`Le stockage local est indisponible.`));
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function run(stores, mode, action) {
  const db = await openStorage();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, mode);
    const request = action(...stores.map(name => transaction.objectStore(name)));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(new Error(transaction.error?.name === 'QuotaExceededError'
      ? t`Il n’y a plus assez de place sur cet appareil.` : t`Impossible d’enregistrer sur cet appareil.`));
  });
}

const treeFiles = id => IDBKeyRange.bound([id], [id, []]);

export const readFile = (tree, name) => run(['files'], 'readonly', files => files.get([tree, name]));
export const writeFile = (tree, name, blob) => run(['files'], 'readwrite', files => files.put(blob, [tree, name]));
export const deleteFile = (tree, name) => run(['files'], 'readwrite', files => files.delete([tree, name]));

export const listFiles = async tree => (await run(['files'], 'readonly', files => files.getAllKeys(treeFiles(tree)))).map(([, name]) => name);

export const readTreeCopy = id => run(['trees'], 'readonly', trees => trees.get(id));
export const listTreeCopies = () => run(['trees'], 'readonly', trees => trees.getAll());
export const writeTreeCopy = (tree, gedcom) => run(['trees'], 'readwrite', trees => trees.put({ id: tree.id, tree, gedcom }));

/** Drops the files of a tree, and its offline copy if it is an online one. */
export const forgetTree = id => run(['trees', 'files'], 'readwrite', (trees, files) => {
  if (isCloudId(id)) trees.delete(id);
  files.delete(treeFiles(id));
});

/** Drops everything that belongs to the account, for instance when signing out. */
export const forgetOnlineTrees = () => run(['trees', 'files'], 'readwrite', (trees, files) => {
  trees.clear();
  files.delete(IDBKeyRange.bound(['cloud:'], ['cloud;']));
});
