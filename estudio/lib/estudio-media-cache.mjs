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
      req.onsuccess = () => resolve(req.result);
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
      tx.onerror = () => { db.close?.(); resolve(false); };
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

export async function deleteClipFromCache(key) {
  if (!key) return false;
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(String(key));
      tx.oncomplete = () => { db.close?.(); resolve(true); };
      tx.onerror = () => { db.close?.(); resolve(false); };
    } catch {
      db.close?.();
      resolve(false);
    }
  });
}
