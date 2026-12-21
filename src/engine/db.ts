import type { PrintJob, PrintPreset, PrinterDevice } from './types';

const DB_NAME = 'uniprint_engine_db';
const DB_VERSION = 1;

const STORE_PRINTERS = 'printers';
const STORE_JOBS = 'jobs';
const STORE_PRESETS = 'presets';

type StoreName = typeof STORE_PRINTERS | typeof STORE_JOBS | typeof STORE_PRESETS;

let dbPromise: Promise<IDBDatabase> | null = null;
const memoryFallback: Record<StoreName, Map<string, unknown>> = {
  printers: new Map(),
  jobs: new Map(),
  presets: new Map(),
};

function canUseIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PRINTERS)) {
        db.createObjectStore(STORE_PRINTERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_JOBS)) {
        db.createObjectStore(STORE_JOBS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PRESETS)) {
        db.createObjectStore(STORE_PRESETS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

async function getAll<T>(storeName: StoreName): Promise<T[]> {
  if (!canUseIndexedDb()) {
    return Array.from(memoryFallback[storeName].values()) as T[];
  }
  try {
    const db = await openDatabase();
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return Array.from(memoryFallback[storeName].values()) as T[];
  }
}

async function putItem<T extends { id: string }>(storeName: StoreName, item: T): Promise<void> {
  memoryFallback[storeName].set(item.id, item);
  if (!canUseIndexedDb()) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful degradation to in-memory fallback when storage quota is restricted.
  }
}

async function deleteItem(storeName: StoreName, id: string): Promise<void> {
  memoryFallback[storeName].delete(id);
  if (!canUseIndexedDb()) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage deletion failure in restricted environments.
  }
}

export const printDb = {
  getPrinters: () => getAll<PrinterDevice>(STORE_PRINTERS),
  savePrinter: (printer: PrinterDevice) => putItem(STORE_PRINTERS, printer),
  deletePrinter: (id: string) => deleteItem(STORE_PRINTERS, id),

  getJobs: async () => {
    const list = await getAll<PrintJob>(STORE_JOBS);
    return list.sort((a, b) => b.createdAt - a.createdAt);
  },
  saveJob: (job: PrintJob) => putItem(STORE_JOBS, job),
  deleteJob: (id: string) => deleteItem(STORE_JOBS, id),

  getPresets: async () => {
    const list = await getAll<PrintPreset>(STORE_PRESETS);
    return list.sort((a, b) => a.createdAt - b.createdAt);
  },
  savePreset: (preset: PrintPreset) => putItem(STORE_PRESETS, preset),
  deletePreset: (id: string) => deleteItem(STORE_PRESETS, id),

  purgeLegacyIds: async (
    printerIds: string[],
    jobIds: string[],
    presetIds: string[],
  ) => {
    await Promise.all([
      ...printerIds.map((id) => deleteItem(STORE_PRINTERS, id)),
      ...jobIds.map((id) => deleteItem(STORE_JOBS, id)),
      ...presetIds.map((id) => deleteItem(STORE_PRESETS, id)),
    ]);
  },
};
