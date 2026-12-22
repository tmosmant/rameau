// A file chosen on a page of the site, handed to the application, which opens on another address.
// It stays on the device: it only goes through the browser's own storage, and is deleted once read.

function store(mode, act) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rameau-handoff', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('files', mode);
      const asked = act(transaction.objectStore('files'));
      transaction.oncomplete = () => { db.close(); resolve(asked.result); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
}

export const leaveFile = file => store('readwrite', files => files.put(file, 'file'));

export async function takeFile() {
  const file = await store('readonly', files => files.get('file'));
  await store('readwrite', files => files.clear());
  return file ?? null;
}
