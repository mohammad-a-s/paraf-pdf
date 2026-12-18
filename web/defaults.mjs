// Default paraf and signature files, kept in this browser's IndexedDB only. Nothing leaves the device.
const DB = 'paraf-pdf';
const STORE = 'sources';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveSource(kind, file) {
  const record = { name: file.name, type: file.type, lastModified: file.lastModified, data: await file.arrayBuffer() };
  await run('readwrite', store => store.put(record, kind));
}

export async function loadSource(kind) {
  const record = await run('readonly', store => store.get(kind));
  return record ? new File([record.data], record.name, { type: record.type, lastModified: record.lastModified }) : null;
}

export function forgetSource(kind) {
  return run('readwrite', store => store.delete(kind));
}
