import { t } from './i18n.js';
import { deleteLocalHistory } from './local-history.js';

let connection;

function openStorage() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('rameau-trees', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('trees', { keyPath: 'id' });
        request.result.createObjectStore('records');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error(t`Le stockage local est indisponible.`));
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listLocalTrees() {
  const db = await openStorage();
  const trees = await result(db.transaction('trees').objectStore('trees').getAll());
  return trees.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadLocalTree(id) {
  const db = await openStorage();
  const transaction = db.transaction(['trees', 'records']);
  const [tree, roots] = await Promise.all([
    result(transaction.objectStore('trees').get(id)),
    result(transaction.objectStore('records').get(id)),
  ]);
  if (!tree || !roots) throw new Error(t`Cet arbre enregistré est introuvable.`);
  return { tree, roots };
}

export async function saveLocalTree(tree, project) {
  const db = await openStorage();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['trees', 'records'], 'readwrite');
    const trees = transaction.objectStore('trees');
    const next = { ...tree, revision: tree.revision + 1, updatedAt: Date.now(), people: project.people?.size };
    let conflict = false;
    transaction.oncomplete = () => resolve(next);
    transaction.onabort = () => reject(new Error(conflict
      ? t`Cet arbre a changé dans un autre onglet. Rouvre la version enregistrée avant de modifier la fiche.`
      : t`Impossible d’enregistrer sur cet appareil. Tes saisies sont encore dans le formulaire.`));
    const check = trees.get(tree.id);
    check.onsuccess = () => {
      if ((check.result?.revision ?? 0) !== tree.revision) {
        conflict = true;
        transaction.abort();
        return;
      }
      // The tree may have been renamed in another tab, which leaves its revision unchanged.
      if (check.result) next.name = check.result.name;
      trees.put(next);
      transaction.objectStore('records').put(project.roots, tree.id);
    };
  });
}

/** Adds a tree that comes from the old address as it was there, revision and dates included. */
export async function receiveLocalTree(tree, roots) {
  const db = await openStorage();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['trees', 'records'], 'readwrite');
    transaction.objectStore('trees').put(tree);
    transaction.objectStore('records').put(roots, tree.id);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(new Error(t`Impossible d’enregistrer cet arbre sur cet appareil.`));
  });
}

export async function renameLocalTree(id, name) {
  const db = await openStorage();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('trees', 'readwrite');
    const trees = transaction.objectStore('trees');
    let next;
    transaction.oncomplete = () => resolve(next);
    transaction.onabort = () => reject(new Error(t`Impossible de renommer cet arbre sur cet appareil.`));
    const current = trees.get(id);
    current.onsuccess = () => {
      if (!current.result) return transaction.abort();
      next = { ...current.result, name };
      trees.put(next);
    };
  });
}

export async function deleteLocalTree(id) {
  const db = await openStorage();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(['trees', 'records'], 'readwrite');
    transaction.objectStore('trees').delete(id);
    transaction.objectStore('records').delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(new Error(t`Impossible de supprimer cet arbre de cet appareil.`));
  });
  await deleteLocalHistory(id).catch(() => { /* The tree itself is gone. */ });
}
