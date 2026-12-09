import { createStarterNotebookData } from '../constants/notebookDefaults';

const DB_NAME = 'PinkPagesDB';
const DB_VERSION = 1;
const STORE_NOTEBOOKS = 'notebooks';
const STORE_PAGES = 'pages';
const STORE_TOC = 'toc';
const DEFAULT_ID = 'default';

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

export async function loadNotebookState() {
  const db = await openDb();
  const tx = db.transaction([STORE_NOTEBOOKS, STORE_PAGES, STORE_TOC], 'readonly');
  const notebookStore = tx.objectStore(STORE_NOTEBOOKS);
  const pageStore = tx.objectStore(STORE_PAGES);
  const tocStore = tx.objectStore(STORE_TOC);

  const [notebook, allPages, toc] = await Promise.all([
    requestToPromise(notebookStore.get(DEFAULT_ID)),
    requestToPromise(pageStore.getAll()),
    requestToPromise(tocStore.get(DEFAULT_ID)),
  ]);

  await transactionDone(tx);

  if (!notebook || !Array.isArray(notebook.pageOrder) || notebook.pageOrder.length === 0) {
    const starter = createStarterNotebookData();
    await saveFullBundle(starter.notebook, starter.pages, starter.toc);
    return starter;
  }

  const pageMap = new Map(allPages.map((p) => [p.id, p]));
  const orderedPages = notebook.pageOrder
    .map((id) => pageMap.get(id))
    .filter(Boolean);

  if (orderedPages.length === 0) {
    const starter = createStarterNotebookData();
    await saveFullBundle(starter.notebook, starter.pages, starter.toc);
    return starter;
  }

  return {
    notebook,
    pages: orderedPages,
    toc: toc || { id: DEFAULT_ID, items: [], updatedAt: Date.now() },
  };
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

export async function exportNotebookBundle() {
  const state = await loadNotebookState();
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
