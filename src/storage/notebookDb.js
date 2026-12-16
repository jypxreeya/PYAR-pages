import { createStarterNotebookData } from '../constants/notebookDefaults';

const DB_NAME = 'PinkPagesDB';
const DB_VERSION = 2;
const STORE_NOTEBOOKS = 'notebooks';
const STORE_PAGES = 'pages';
const STORE_TOC = 'toc';
const STORE_SYNC_META = 'sync_meta';
const DEFAULT_ID = 'default';
const PENDING_QUEUE_KEY = 'pending_cloud_queue';
const MIGRATION_META_KEY = 'cloud_migration_meta';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NOTEBOOKS)) {
        db.createObjectStore(STORE_NOTEBOOKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PAGES)) {
        db.createObjectStore(STORE_PAGES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TOC)) {
        db.createObjectStore(STORE_TOC, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_META)) {
        db.createObjectStore(STORE_SYNC_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB.'));
    };
  });

  return dbPromise;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed.'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
  });
}

/**
 * Reads existing IndexedDB notebook data WITHOUT initializing or overwriting anything.
 * Returns null if no local notebook exists yet.
 */
export async function readExistingLocalNotebook() {
  try {
    const db = await openDb();
    const tx = db.transaction([STORE_NOTEBOOKS, STORE_PAGES, STORE_TOC], 'readonly');
    const [notebook, allPages, toc] = await Promise.all([
      requestToPromise(tx.objectStore(STORE_NOTEBOOKS).get(DEFAULT_ID)),
      requestToPromise(tx.objectStore(STORE_PAGES).getAll()),
      requestToPromise(tx.objectStore(STORE_TOC).get(DEFAULT_ID)),
    ]);
    await transactionDone(tx);

    if (!notebook || !Array.isArray(notebook.pageOrder) || notebook.pageOrder.length === 0) {
      return null;
    }

    const pageMap = new Map(allPages.map((p) => [p.id, p]));
    const orderedPages = notebook.pageOrder.map((id) => pageMap.get(id)).filter(Boolean);
    if (orderedPages.length === 0) {
      return null;
    }

    return {
      notebook,
      pages: orderedPages,
      toc: toc || { id: DEFAULT_ID, items: [], updatedAt: Date.now() },
    };
  } catch {
    return null;
  }
}

export async function loadNotebookState() {
  const existing = await readExistingLocalNotebook();
  if (existing) {
    return existing;
  }
  const starter = createStarterNotebookData();
  await saveFullBundle(starter.notebook, starter.pages, starter.toc);
  return starter;
}

export async function saveFullBundle(notebook, pages, toc) {
  const db = await openDb();
  const tx = db.transaction([STORE_NOTEBOOKS, STORE_PAGES, STORE_TOC], 'readwrite');
  const notebookStore = tx.objectStore(STORE_NOTEBOOKS);
  const pageStore = tx.objectStore(STORE_PAGES);
  const tocStore = tx.objectStore(STORE_TOC);

  notebookStore.put({ ...notebook, id: DEFAULT_ID, updatedAt: Date.now() });
  for (const page of pages) {
    pageStore.put(page);
  }
  if (toc) {
    tocStore.put({ ...toc, id: DEFAULT_ID, updatedAt: Date.now() });
  }

  await transactionDone(tx);
}

export async function saveNotebookChanges({ notebook, updatedPages = [], deletedPageIds = [], toc }) {
  const db = await openDb();
  const stores = [];
  if (notebook) stores.push(STORE_NOTEBOOKS);
  if (updatedPages.length > 0 || deletedPageIds.length > 0) stores.push(STORE_PAGES);
  if (toc) stores.push(STORE_TOC);

  if (stores.length === 0) return;

  const tx = db.transaction(stores, 'readwrite');

  if (notebook) {
    tx.objectStore(STORE_NOTEBOOKS).put({
      ...notebook,
      id: DEFAULT_ID,
      updatedAt: Date.now(),
    });
  }

  if (updatedPages.length > 0 || deletedPageIds.length > 0) {
    const pageStore = tx.objectStore(STORE_PAGES);
    for (const page of updatedPages) {
      pageStore.put(page);
    }
    for (const pageId of deletedPageIds) {
      pageStore.delete(pageId);
    }
  }

  if (toc) {
    tx.objectStore(STORE_TOC).put({
      ...toc,
      id: DEFAULT_ID,
      updatedAt: Date.now(),
    });
  }

  await transactionDone(tx);
}

export async function savePendingCloudQueue(queuePayload) {
  const db = await openDb();
  const tx = db.transaction([STORE_SYNC_META], 'readwrite');
  if (!queuePayload) {
    tx.objectStore(STORE_SYNC_META).delete(PENDING_QUEUE_KEY);
  } else {
    tx.objectStore(STORE_SYNC_META).put({
      key: PENDING_QUEUE_KEY,
      value: queuePayload,
      updatedAt: Date.now(),
    });
  }
  await transactionDone(tx);
}

export async function loadPendingCloudQueue() {
  try {
    const db = await openDb();
    const tx = db.transaction([STORE_SYNC_META], 'readonly');
    const row = await requestToPromise(tx.objectStore(STORE_SYNC_META).get(PENDING_QUEUE_KEY));
    await transactionDone(tx);
    return row?.value || null;
  } catch {
    return null;
  }
}

export async function getCloudMigrationMeta() {
  try {
    const db = await openDb();
    const tx = db.transaction([STORE_SYNC_META], 'readonly');
    const row = await requestToPromise(tx.objectStore(STORE_SYNC_META).get(MIGRATION_META_KEY));
    await transactionDone(tx);
    return row?.value || null;
  } catch {
    return null;
  }
}

export async function setCloudMigrationMeta(meta) {
  const db = await openDb();
  const tx = db.transaction([STORE_SYNC_META], 'readwrite');
  tx.objectStore(STORE_SYNC_META).put({
    key: MIGRATION_META_KEY,
    value: meta,
    updatedAt: Date.now(),
  });
  await transactionDone(tx);
}

export async function exportNotebookBundle(inMemoryState = null) {
  const state = inMemoryState || (await readExistingLocalNotebook()) || createStarterNotebookData();
  return {
    app: 'PinkPages',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    ...state,
  };
}

export async function getStorageEstimate() {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      return {
        usageBytes: estimate.usage || 0,
        quotaBytes: estimate.quota || 0,
      };
    } catch {
      return null;
    }
  }
  return null;
}
