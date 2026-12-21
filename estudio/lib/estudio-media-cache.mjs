// M6-05 (R5) · Caché local liviana en IndexedDB para conservar videos al recargar sin llenar RAM

const DB_NAME = 'yod_cine_media_cache_v1';
const STORE_NAME = 'clips';

function openCacheDb() {
  if (typeof globalThis.indexedDB?.open !== 'function') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = globalThis.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close?.(); resolve(db); };
      req.onblocked = () => resolve(null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveClipBlobToCache(key, blob) {
  if (!key || !blob) return false;
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, String(key));
      tx.oncomplete = () => { db.close?.(); resolve(true); };
      tx.onerror = tx.onabort = () => { db.close?.(); resolve(false); };
    } catch {
      db.close?.();
      resolve(false);
    }
  });
}

export async function loadClipObjectUrlFromCache(key) {
  if (!key || typeof URL?.createObjectURL !== 'function') return '';
  const db = await openCacheDb();
  if (!db) return '';
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(String(key));
      req.onsuccess = () => {
        const blob = req.result;
        db.close?.();
        if (!blob) return resolve('');
        try { resolve(URL.createObjectURL(blob)); } catch { resolve(''); }
      };
      req.onerror = () => { db.close?.(); resolve(''); };
    } catch {
      db.close?.();
      resolve('');
    }
  });
}

export async function loadBlobFromCache(key) {
  if (!key) return null;
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(String(key));
      req.onsuccess = () => { db.close?.(); resolve(req.result || null); };
      req.onerror = () => { db.close?.(); resolve(null); };
    } catch { db.close?.(); resolve(null); }
  });
}

export async function deleteFromCache(keys = []) {
  const list = keys.filter(Boolean);
  if (!list.length) return false;
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      list.forEach(k => tx.objectStore(STORE_NAME).delete(String(k)));
      tx.oncomplete = () => { db.close?.(); resolve(true); };
      tx.onerror = tx.onabort = () => { db.close?.(); resolve(false); };
    } catch { db.close?.(); resolve(false); }
  });
}
