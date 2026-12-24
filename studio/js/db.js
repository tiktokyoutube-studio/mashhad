// ===== تخزين دائم (IndexedDB) =====
const DB_NAME = 'mashhad-studio';
const DB_VER = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const rq = indexedDB.open(DB_NAME, DB_VER);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    const isReq = out && typeof out === 'object' && 'readyState' in out;
    t.oncomplete = () => res(isReq ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export const db = {
  put: (store, val) => tx(store, 'readwrite', (s) => s.put(val)),
  get: (store, key) => tx(store, 'readonly', (s) => s.get(key)),
  all: (store) => tx(store, 'readonly', (s) => s.getAll()),
  del: (store, key) => tx(store, 'readwrite', (s) => s.delete(key)),
  kvGet: async (k) => (await tx('kv', 'readonly', (s) => s.get(k)))?.v,
  kvSet: (k, v) => tx('kv', 'readwrite', (s) => s.put({ k, v })),
};
