// Almacenamiento local (IndexedDB). Todo se guarda en el propio móvil.
const DB_NAME = 'edna-moda';
const DB_VERSION = 1;
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('outfits')) db.createObjectStore('outfits', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('history')) db.createObjectStore('history', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : r);
    t.onerror = () => reject(t.error);
  });
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const db = {
  all: (store) => tx(store, 'readonly', (s) => s.getAll()),
  get: (store, id) => tx(store, 'readonly', (s) => s.get(id)),
  put: (store, obj) => tx(store, 'readwrite', (s) => s.put(obj)),
  del: (store, id) => tx(store, 'readwrite', (s) => s.delete(id)),
  clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
  getKV: (key) => tx('kv', 'readonly', (s) => s.get(key)),
  setKV: (key, val) => tx('kv', 'readwrite', (s) => s.put(val, key)),
};

// Pide al navegador que no borre los datos (importante en iPhone).
export async function persist() {
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch {}
}

const blobToDataURL = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
const dataURLToBlob = async (u) => (await fetch(u)).blob();

// Copia de seguridad completa en un JSON (con imágenes).
export async function exportAll() {
  const out = { version: 1, date: new Date().toISOString() };
  for (const store of ['items', 'outfits', 'history']) {
    const rows = await db.all(store);
    out[store] = await Promise.all(rows.map(async (r) => {
      const c = { ...r };
      for (const k of Object.keys(c)) if (c[k] instanceof Blob) c[k] = { __blob: await blobToDataURL(c[k]) };
      return c;
    }));
  }
  const kvKeys = ['settings', 'mePhoto', 'plan', 'trips'];
  out.kv = {};
  for (const k of kvKeys) {
    let v = await db.getKV(k);
    if (v instanceof Blob) v = { __blob: await blobToDataURL(v) };
    if (v !== undefined) out.kv[k] = v;
  }
  return new Blob([JSON.stringify(out)], { type: 'application/json' });
}

export async function importAll(file) {
  const data = JSON.parse(await file.text());
  const revive = async (v) => (v && v.__blob ? dataURLToBlob(v.__blob) : v);
  for (const store of ['items', 'outfits', 'history']) {
    for (const row of data[store] || []) {
      for (const k of Object.keys(row)) row[k] = await revive(row[k]);
      await db.put(store, row);
    }
  }
  for (const [k, v] of Object.entries(data.kv || {})) await db.setKV(k, await revive(v));
}
