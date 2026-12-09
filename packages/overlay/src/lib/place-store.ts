/**
 * Placed images kept in the browser (IndexedDB, this site only) so they survive a reload or hot update until you
 * send or clear them. One entry per page path. Nothing leaves the browser; every call fails quietly.
 */
const DB = 'agent-hover-place';
const STORE = 'placed';

/** The file's bytes, not the File: Safari won't keep a Blob in IndexedDB in a private window. */
export interface StoredAsset { bytes: ArrayBuffer; mime: string; name: string }
export interface StoredItem {
  id: number;
  versions: StoredAsset[];
  active: number;
  anchorSel: string;
  dx: number;
  dy: number;
  px: number;
  py: number;
  w: number;
  rot: number;
  align: string | null;
  alt: string;
  note: string;
  z: number;
  /** Behind the text of what it sits on (absent in saves from before 0.3). */
  behind?: boolean;
  /** 0 to 1 (absent: 1). */
  op?: number;
  mode: 'free' | 'layout';
  atSel: { parent: string; before: string | null; row: boolean } | null;
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadPlaced(key: string): Promise<StoredItem[] | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => { db.close(); resolve(Array.isArray(req.result) ? req.result : null); };
      req.onerror = () => { db.close(); resolve(null); };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/** Saves the page's placed images; an empty list removes the entry. */
export async function savePlaced(key: string, items: StoredItem[]): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const s = tx.objectStore(STORE);
      if (items.length) s.put(items, key);
      else s.delete(key);
      tx.oncomplete = tx.onerror = tx.onabort = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}
