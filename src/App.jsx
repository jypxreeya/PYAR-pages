import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_NOTEBOOK_SETTINGS,
  MAX_PAGES,
  createDefaultPage,
  createPageId,
  createStarterNotebookData,
} from './constants/notebookDefaults';
import {
  getCloudMigrationMeta,
  loadNotebookState,
  loadPendingCloudQueue,
  readExistingLocalNotebook,
  saveFullBundle,
  saveNotebookChanges,
  savePendingCloudQueue,
  setCloudMigrationMeta,
} from './storage/notebookDb';
import { isSupabaseConfigured } from './storage/supabaseClient';
import {
  checkOwnerTokenValid,
  fetchSharedNotebookFromCloud,
  getStoredOwnerToken,
  migrateBundleToCloud,
  saveChangesToCloud,
  setStoredOwnerToken,
  subscribeToNotebookRealtime,
  verifyOwnerPin,
} from './storage/cloudSync';
import { extractIndexMetadataFromHtml } from './utils/searchUtils';
import { remapTocForPageOrderChange } from './utils/tocUtils';

import {
  BookHeart,
  PanelRightClose,
  PanelRightOpen,
  Lock,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  WifiOff,
  Save,
} from 'lucide-react';
import NotebookStage from './components/NotebookStage';
import PageStylePopover from './components/PageStylePopover';
import SettingsModal from './components/SettingsModal';
import OwnerPinModal from './components/OwnerPinModal';
import SidePanel from './components/SidePanel';

export default function App() {
  const cloudConfigured = isSupabaseConfigured();

  const [isLoaded, setIsLoaded] = useState(false);
  const [fatalLoadError, setFatalLoadError] = useState('');
  const [infoBanner, setInfoBanner] = useState('');
  const [conflictBanner, setConflictBanner] = useState(null); // { message }

  const [notebook, setNotebook] = useState(null);
  const [pages, setPages] = useState([]);
  const [toc, setToc] = useState({ id: 'default', items: [] });
  const [currentPageIndex, setCurrentPageIndex] = useState(0);

  // Owner auth (read-only public default when cloud is configured)
  const [ownerToken, setOwnerToken] = useState(() =>
    cloudConfigured ? getStoredOwnerToken() : 'local-only'
  );
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const isOwnerMode = !cloudConfigured || Boolean(ownerToken);

  // Migration state
  const [pendingLocalMigration, setPendingLocalMigration] = useState(null);
  const [cloudIsEmpty, setCloudIsEmpty] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);

  const [mode, setMode] = useState('text'); // 'text' | 'draw'
  const [editor, setEditor] = useState(null);

  // Drawing tool state
  const [drawTool, setDrawTool] = useState('pen');
  const [drawStrokeColor, setDrawStrokeColor] = useState('#D979A5');
  const [drawFillColor, setDrawFillColor] = useState('#F8C8DC');
  const [drawBrushSize, setDrawBrushSize] = useState(3);
  const [drawOpacity, setDrawOpacity] = useState(1);
  const [drawHistoryState, setDrawHistoryState] = useState({
    canUndo: false,
    canRedo: false,
    hasSelection: false,
  });

  // UI overlays & collapsible Right Side Panel
  const [isSidePanelOpen, setIsSidePanelOpen] = useState(false);
  const [sidePanelTab, setSidePanelTab] = useState('tools');
  const [isPageStyleOpen, setIsPageStyleOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [searchMatchTerm, setSearchMatchTerm] = useState('');
  const [flipTransition, setFlipTransition] = useState(null);

  // Save state
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving' | 'unsaved' | 'offline' | 'error'
  const [saveError, setSaveError] = useState('');

  const drawingLayerRef = useRef(null);
  const searchInputRef = useRef(null);
  const sheetRef = useRef(null);
  const saveTimerRef = useRef(null);

  const latestRef = useRef({ notebook: null, pages: [], toc: null, ownerToken });
  latestRef.current = { notebook, pages, toc, ownerToken };

  const versionsRef = useRef({ notebook: 1, toc: 1, pages: {} });

  const dirtyRef = useRef({
    notebookDirty: false,
    tocDirty: false,
    dirtyPageIds: new Set(),
    deletedPageIds: new Set(),
    revision: 0,
  });

  const loadFromCloudOrLocal = useCallback(async () => {
    setIsLoaded(false);
    setFatalLoadError('');
    setInfoBanner('');
    setConflictBanner(null);

    if (!cloudConfigured) {
      try {
        const local = await loadNotebookState();
        setNotebook({
          ...local.notebook,
          settings: {
            ...DEFAULT_NOTEBOOK_SETTINGS,
            ...(local.notebook.settings || {}),
          },
        });
        setPages(local.pages);
        setToc(local.toc || { id: 'default', items: [] });
        setCurrentPageIndex(local.pages.length > 1 ? 1 : 0);
        setInfoBanner(
          'Cloud database environment variables (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are not set. Running in local IndexedDB mode.'
        );
        setSaveStatus('saved');
        setIsLoaded(true);
      } catch (err) {
        setFatalLoadError(err?.message || 'Failed to open local storage.');
      }
      return;
    }

    // Validate existing stored owner token in background
    const storedTok = getStoredOwnerToken();
    if (storedTok) {
      checkOwnerTokenValid(storedTok).then((valid) => {
        if (!valid) {
          setOwnerToken('');
        }
      });
    }

    try {
      const cloudRes = await fetchSharedNotebookFromCloud();

      if (cloudRes.status === 'found') {
        setNotebook(cloudRes.notebook);
        setPages(cloudRes.pages);
        setToc(cloudRes.toc);
        versionsRef.current = cloudRes.versions;
        setCloudIsEmpty(false);
        setCurrentPageIndex((prev) =>
          prev < cloudRes.pages.length ? prev : cloudRes.pages.length > 1 ? 1 : 0
        );

        // Check if existing IndexedDB has unmigrated local user notes before touching IndexedDB
        const [localExisting, migMeta, pendingQueue] = await Promise.all([
          readExistingLocalNotebook(),
          getCloudMigrationMeta(),
          loadPendingCloudQueue(),
        ]);

        if (pendingQueue && (pendingQueue.notebookDirty || pendingQueue.tocDirty || pendingQueue.dirtyPageIds?.length || pendingQueue.deletedPageIds?.length)) {
          // Restore unsynced offline changes on top of cloud state if owner was editing offline
          if (pendingQueue.notebookDirty && pendingQueue.notebook) {
            dirtyRef.current.notebookDirty = true;
            setNotebook(pendingQueue.notebook);
          }
          if (pendingQueue.tocDirty && pendingQueue.toc) {
            dirtyRef.current.tocDirty = true;
            setToc(pendingQueue.toc);
          }
          if (Array.isArray(pendingQueue.updatedPages) && pendingQueue.updatedPages.length > 0) {
            const upMap = new Map(pendingQueue.updatedPages.map((p) => [p.id, p]));
            pendingQueue.dirtyPageIds?.forEach((id) => dirtyRef.current.dirtyPageIds.add(id));
            setPages((prev) => prev.map((p) => upMap.get(p.id) || p));
          }
          pendingQueue.deletedPageIds?.forEach((id) => dirtyRef.current.deletedPageIds.add(id));
          setSaveStatus('unsaved');
        } else if (localExisting && !migMeta?.migrated) {
          // Keep existing IndexedDB intact and let owner decide if they want to upload it
          setPendingLocalMigration(localExisting);
        } else {
          await saveFullBundle(cloudRes.notebook, cloudRes.pages, cloudRes.toc);
        }

        setIsLoaded(true);
        return;
      }

      // Cloud database is empty: NEVER overwrite; check existing IndexedDB safely
      setCloudIsEmpty(true);
      const localExisting = await readExistingLocalNotebook();
      if (localExisting) {
        setNotebook({
          ...localExisting.notebook,
          settings: {
            ...DEFAULT_NOTEBOOK_SETTINGS,
            ...(localExisting.notebook.settings || {}),
          },
        });
        setPages(localExisting.pages);
        setToc(localExisting.toc);
        setCurrentPageIndex(localExisting.pages.length > 1 ? 1 : 0);
        setPendingLocalMigration(localExisting);
        setInfoBanner(
          'Your local notebook was found! Unlock Owner Mode to upload and verify it in the shared cloud database.'
        );
      } else {
        const starter = createStarterNotebookData();
        setNotebook(starter.notebook);
        setPages(starter.pages);
        setToc(starter.toc);
        setCurrentPageIndex(1);
        setInfoBanner(
          'Shared cloud notebook is not initialized yet. Unlock Owner Mode to initialize it in Supabase.'
        );
      }
      setIsLoaded(true);
    } catch (err) {
      setFatalLoadError(
        err?.message ||
          'Could not connect to the shared PinkPages cloud database. Please check your internet connection and retry.'
      );
    }
  }, [cloudConfigured]);

  useEffect(() => {
    loadFromCloudOrLocal();
  }, [loadFromCloudOrLocal]);

  // Helper: execute verified migration of a bundle to Supabase
  const runCloudMigration = useCallback(
    async (bundle, tokenOverride = '', forceOverwrite = false) => {
      const tok = tokenOverride || latestRef.current.ownerToken;
      if (!tok || !cloudConfigured) return;

      setIsMigrating(true);
      setSaveStatus('saving');
      try {
        const res = await migrateBundleToCloud({
          ownerToken: tok,
          notebook: bundle.notebook,
          pages: bundle.pages,
          toc: bundle.toc,
          forceOverwrite,
        });
        if (res.verified) {
          versionsRef.current = res.versions;
          await setCloudMigrationMeta({
            migrated: true,
            verifiedAt: Date.now(),
            pageCount: res.pageCount,
          });
          await saveFullBundle(bundle.notebook, bundle.pages, bundle.toc);
          setPendingLocalMigration(null);
          setCloudIsEmpty(false);
          setInfoBanner('');
          setSaveStatus('saved');
          setSaveError('');
        }
      } catch (err) {
        setSaveStatus('error');
        setSaveError(err?.message || 'Cloud migration failed.');
        throw err;
      } finally {
        setIsMigrating(false);
      }
    },
    [cloudConfigured]
  );

  // Auto-bootstrap / auto-migrate when owner unlocks and cloud is empty
  useEffect(() => {
    if (!cloudConfigured || !ownerToken || !isLoaded || !cloudIsEmpty || isMigrating) {
      return;
    }
    const { notebook: nb, pages: pgs, toc: tc } = latestRef.current;
    if (!nb || pgs.length === 0) return;

    runCloudMigration({ notebook: nb, pages: pgs, toc: tc }, ownerToken, false).catch(
      () => {
        // Error already surfaced via saveStatus / saveError
      }
    );
  }, [cloudConfigured, cloudIsEmpty, isLoaded, isMigrating, ownerToken, runCloudMigration]);

  const commitSave = useCallback(
    async (forceOverwrite = false) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const dirty = dirtyRef.current;
      const { notebook: nb, pages: pgs, toc: tc, ownerToken: tok } = latestRef.current;
      if (!nb) return;

      const hasAnything =
        dirty.notebookDirty ||
        dirty.tocDirty ||
        dirty.dirtyPageIds.size > 0 ||
        dirty.deletedPageIds.size > 0;

      if (!hasAnything) {
        setSaveStatus('saved');
        return;
      }

      const startRevision = dirty.revision;
      const pageIdsToSave = Array.from(dirty.dirtyPageIds);
      const deletedIds = Array.from(dirty.deletedPageIds);
      const saveNb = dirty.notebookDirty ? nb : null;
      const saveTc = dirty.tocDirty ? tc : null;

      const pageMap = new Map(pgs.map((p) => [p.id, p]));
      const updatedPages = pageIdsToSave.map((id) => pageMap.get(id)).filter(Boolean);

      // Always persist locally in IndexedDB first as an immediate safety net
      try {
        await saveNotebookChanges({
          notebook: saveNb,
          updatedPages,
          deletedPageIds: deletedIds,
          toc: saveTc,
        });
      } catch {
        // Continue to cloud save
      }

      if (!cloudConfigured) {
        dirty.notebookDirty = false;
        dirty.tocDirty = false;
        dirty.dirtyPageIds.clear();
        dirty.deletedPageIds.clear();
        setSaveStatus('saved');
        return;
      }

      if (!tok) {
        setSaveStatus('error');
        setSaveError('Owner authorization required to save to cloud.');
        setIsPinModalOpen(true);
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await savePendingCloudQueue({
          notebookDirty: dirty.notebookDirty,
          tocDirty: dirty.tocDirty,
          dirtyPageIds: pageIdsToSave,
          deletedPageIds: deletedIds,
          notebook: saveNb,
          toc: saveTc,
          updatedPages,
        });
        setSaveStatus('offline');
        setSaveError('Offline: changes queued locally and will sync when reconnected.');
        return;
      }

      dirty.notebookDirty = false;
      dirty.tocDirty = false;
      dirty.dirtyPageIds.clear();
      dirty.deletedPageIds.clear();

      setSaveStatus('saving');
      setSaveError('');

      try {
        const res = await saveChangesToCloud({
          ownerToken: tok,
          notebook: saveNb,
          updatedPages,
          deletedPageIds: deletedIds,
          toc: saveTc,
          expectedVersions: {
            notebook: versionsRef.current.notebook,
            toc: versionsRef.current.toc,
            pages: Object.fromEntries(
              updatedPages.map((p) => [p.id, versionsRef.current.pages?.[p.id] ?? 1])
            ),
          },
          forceOverwrite,
        });

        if (res.versions) {
          if (typeof res.versions.notebook === 'number') {
            versionsRef.current.notebook = res.versions.notebook;
          }
          if (typeof res.versions.toc === 'number') {
            versionsRef.current.toc = res.versions.toc;
          }
          if (res.versions.pages) {
            versionsRef.current.pages = {
              ...versionsRef.current.pages,
              ...res.versions.pages,
            };
          }
        }

        await savePendingCloudQueue(null);
        setConflictBanner(null);

        if (dirtyRef.current.revision === startRevision) {
          setSaveStatus('saved');
        }
      } catch (err) {
        // Restore dirty state so nothing is ever lost
        if (saveNb) dirtyRef.current.notebookDirty = true;
        if (saveTc) dirtyRef.current.tocDirty = true;
        pageIdsToSave.forEach((id) => dirtyRef.current.dirtyPageIds.add(id));
        deletedIds.forEach((id) => dirtyRef.current.deletedPageIds.add(id));

        await savePendingCloudQueue({
          notebookDirty: dirtyRef.current.notebookDirty,
          tocDirty: dirtyRef.current.tocDirty,
          dirtyPageIds: Array.from(dirtyRef.current.dirtyPageIds),
          deletedPageIds: Array.from(dirtyRef.current.deletedPageIds),
          notebook: dirtyRef.current.notebookDirty ? latestRef.current.notebook : null,
          toc: dirtyRef.current.tocDirty ? latestRef.current.toc : null,
          updatedPages: Array.from(dirtyRef.current.dirtyPageIds)
            .map((id) => pageMap.get(id))
            .filter(Boolean),
        }).catch(() => {});

        if (err.code === 'UNAUTHORIZED') {
          setStoredOwnerToken('');
          setOwnerToken('');
          setSaveStatus('error');
          setSaveError('Owner session expired. Unlock with PIN to sync.');
          setIsPinModalOpen(true);
        } else if (err.code === 'CONFLICT') {
          setSaveStatus('error');
          setSaveError(err.message);
          setConflictBanner({
            message:
              err.message ||
              'Another device saved newer changes. Choose to reload latest or overwrite with your edits.',
          });
        } else if (err.code === 'NETWORK') {
          setSaveStatus('offline');
          setSaveError('Network unreachable. Pending changes saved locally and will auto-sync.');
        } else {
          setSaveStatus('error');
          setSaveError(err?.message || 'Failed to save changes to Supabase.');
        }
      }
    },
    [cloudConfigured]
  );

  // Auto-sync when browser regains internet connectivity
  useEffect(() => {
    const handleOnline = () => {
      const d = dirtyRef.current;
      const hasPending =
        d.notebookDirty ||
        d.tocDirty ||
        d.dirtyPageIds.size > 0 ||
        d.deletedPageIds.size > 0;
      if (hasPending && latestRef.current.ownerToken) {
        commitSave();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [commitSave]);

  // Supabase Realtime subscription for cross-device live synchronization
  useEffect(() => {
    if (!cloudConfigured || !isLoaded) return;

    const unsubscribe = subscribeToNotebookRealtime({
      onNotebookRow: (remoteNb) => {
        if ((remoteNb.version || 1) <= (versionsRef.current.notebook || 0)) return;
        if (dirtyRef.current.notebookDirty) {
          setConflictBanner({
            message:
              'Another device updated the notebook layout/title while you have unsaved changes.',
          });
          return;
        }
        versionsRef.current.notebook = remoteNb.version;
        setNotebook(remoteNb);
      },
      onPageUpsert: (remotePage) => {
        const localVer = versionsRef.current.pages?.[remotePage.id] || 0;
        if ((remotePage.version || 1) <= localVer) return;
        if (dirtyRef.current.dirtyPageIds.has(remotePage.id)) {
          setConflictBanner({
            message:
              'Another device saved edits to a page you are currently editing.',
          });
          return;
        }
        versionsRef.current.pages[remotePage.id] = remotePage.version;
        setPages((prev) => {
          const exists = prev.some((p) => p.id === remotePage.id);
          if (exists) {
            return prev.map((p) => (p.id === remotePage.id ? remotePage : p));
          }
          return [...prev, remotePage];
        });
      },
      onPageDelete: (deletedId) => {
        if (dirtyRef.current.dirtyPageIds.has(deletedId)) return;
        delete versionsRef.current.pages[deletedId];
        setPages((prev) => prev.filter((p) => p.id !== deletedId));
      },
      onTocRow: (remoteToc) => {
        if ((remoteToc.version || 1) <= (versionsRef.current.toc || 0)) return;
        if (dirtyRef.current.tocDirty) {
          setConflictBanner({
            message:
              'Another device updated the Table of Contents while you have unsaved changes.',
          });
          return;
        }
        versionsRef.current.toc = remoteToc.version;
        setToc(remoteToc);
      },
    });

    return unsubscribe;
  }, [cloudConfigured, isLoaded]);

  const scheduleAutoSave = useCallback(
    ({ notebookChanged = false, tocChanged = false, pageIds = [], deletedIds = [] } = {}) => {
      if (!isOwnerMode) return;
      const dirty = dirtyRef.current;
      dirty.revision += 1;
      if (notebookChanged) dirty.notebookDirty = true;
      if (tocChanged) dirty.tocDirty = true;
      pageIds.forEach((id) => {
        dirty.deletedPageIds.delete(id);
        dirty.dirtyPageIds.add(id);
      });
      deletedIds.forEach((id) => {
        dirty.dirtyPageIds.delete(id);
        dirty.deletedPageIds.add(id);
      });

      setSaveStatus((prev) => (prev === 'saving' ? 'saving' : 'unsaved'));

      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(() => {
        commitSave();
      }, 650);
    },
    [commitSave, isOwnerMode]
  );

  // Flush pending saves when closing/refreshing tab
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      const d = dirtyRef.current;
      const hasPending =
        d.notebookDirty ||
        d.tocDirty ||
        d.dirtyPageIds.size > 0 ||
        d.deletedPageIds.size > 0;
      if (hasPending) {
        commitSave();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [commitSave]);

  // Global keyboard shortcuts: Ctrl+S (Save), Ctrl+F (Search), Draw Undo/Redo
  useEffect(() => {
    const handleKeyDown = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        if (isOwnerMode) {
          commitSave();
        } else {
          setIsPinModalOpen(true);
        }
        return;
      }
      if (key === 'f') {
        e.preventDefault();
        setSidePanelTab('search');
        setIsSidePanelOpen(true);
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 60);
        return;
      }

      if (mode === 'draw' && isOwnerMode) {
        const tag = document.activeElement?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          drawingLayerRef.current?.undo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          drawingLayerRef.current?.redo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [commitSave, isOwnerMode, mode]);

  const navigateToPage = useCallback(
    (targetPageNumber, matchTerm = '') => {
      if (pages.length === 0) return;
      const clampedNum = Math.max(1, Math.min(pages.length, Number(targetPageNumber) || 1));
      const targetIdx = clampedNum - 1;

      if (targetIdx === currentPageIndex) {
        if (matchTerm) {
          setSearchMatchTerm('');
          setTimeout(() => setSearchMatchTerm(matchTerm), 10);
        }
        return;
      }

      const shouldAnimate = notebook?.settings?.animatePageFlip !== false;
      if (shouldAnimate && sheetRef.current) {
        const rect = sheetRef.current.getBoundingClientRect();
        setFlipTransition({
          key: `${currentPageIndex}-${targetIdx}-${Date.now()}`,
          direction: targetIdx > currentPageIndex ? 'next' : 'prev',
          fromPage: pages[currentPageIndex],
          toPage: pages[targetIdx],
          fromNumber: currentPageIndex + 1,
          toNumber: targetIdx + 1,
          width: rect.width,
          height: rect.height,
        });
      }

      setCurrentPageIndex(targetIdx);
      setSearchMatchTerm(matchTerm);
      setIsPageStyleOpen(false);
    },
    [currentPageIndex, notebook?.settings?.animatePageFlip, pages]
  );

  // Page content change (TipTap)
  const handlePageContentChange = useCallback(
    (pageId, nextHtml) => {
      if (!isOwnerMode) return;
      const { plainText, headings } = extractIndexMetadataFromHtml(nextHtml);
      setPages((prev) =>
        prev.map((p) =>
          p.id === pageId
            ? {
                ...p,
                contentHtml: nextHtml,
                plainText,
                headings,
                updatedAt: Date.now(),
              }
            : p
        )
      );
      scheduleAutoSave({ pageIds: [pageId] });
    },
    [isOwnerMode, scheduleAutoSave]
  );

  // Page drawing change (Fabric)
  const handlePageDrawingChange = useCallback(
    (pageId, drawingJson) => {
      if (!isOwnerMode) return;
      setPages((prev) =>
        prev.map((p) =>
          p.id === pageId ? { ...p, drawingJson, updatedAt: Date.now() } : p
        )
      );
      scheduleAutoSave({ pageIds: [pageId] });
    },
    [isOwnerMode, scheduleAutoSave]
  );

  // Page style update
  const handleUpdateCurrentPageStyle = useCallback(
    (styleUpdates) => {
      if (!isOwnerMode) return;
      const targetPage = pages[currentPageIndex];
      if (!targetPage) return;
      setPages((prev) =>
        prev.map((p) =>
          p.id === targetPage.id
            ? { ...p, style: { ...p.style, ...styleUpdates }, updatedAt: Date.now() }
            : p
        )
      );
      scheduleAutoSave({ pageIds: [targetPage.id] });
    },
    [currentPageIndex, isOwnerMode, pages, scheduleAutoSave]
  );

  const handleApplyStyleToAllNotePages = useCallback(() => {
    if (!isOwnerMode) return;
    const targetPage = pages[currentPageIndex];
    if (!targetPage) return;
    const styleCopy = { ...targetPage.style };
    const changedIds = [];
    setPages((prev) =>
      prev.map((p) => {
        if (p.type === 'toc') return p;
        changedIds.push(p.id);
        return { ...p, style: { ...styleCopy }, updatedAt: Date.now() };
      })
    );
    scheduleAutoSave({ pageIds: changedIds });
    setIsPageStyleOpen(false);
  }, [currentPageIndex, isOwnerMode, pages, scheduleAutoSave]);

  // Add, Duplicate, Delete, Reorder pages (up to 250)
  const applyPageStructureChange = useCallback(
    (nextPages, nextIndex, { addedIds = [], deletedIds = [] } = {}) => {
      if (!isOwnerMode) return;
      const oldOrder = pages.map((p) => p.id);
      const newOrder = nextPages.map((p) => p.id);

      const nextNotebook = {
        ...notebook,
        pageOrder: newOrder,
        updatedAt: Date.now(),
      };
      const remappedItems = remapTocForPageOrderChange(toc.items, oldOrder, newOrder);
      const nextToc = { ...toc, items: remappedItems, updatedAt: Date.now() };

      setPages(nextPages);
      setNotebook(nextNotebook);
      setToc(nextToc);
      setCurrentPageIndex(Math.max(0, Math.min(nextPages.length - 1, nextIndex)));

      scheduleAutoSave({
        notebookChanged: true,
        tocChanged: true,
        pageIds: addedIds,
        deletedIds,
      });
    },
    [isOwnerMode, notebook, pages, scheduleAutoSave, toc]
  );

  const handleAddPage = useCallback(
    (afterIndex = currentPageIndex) => {
      if (!isOwnerMode || pages.length >= MAX_PAGES) return;
      const insertAt = Math.max(1, afterIndex + 1);
      const newPage = createDefaultPage(
        notebook?.settings?.defaultPageStyle || {},
        'note'
      );
      const nextPages = [
        ...pages.slice(0, insertAt),
        newPage,
        ...pages.slice(insertAt),
      ];
      applyPageStructureChange(nextPages, insertAt, { addedIds: [newPage.id] });
    },
    [applyPageStructureChange, currentPageIndex, isOwnerMode, notebook?.settings?.defaultPageStyle, pages]
  );

  const handleDuplicatePage = useCallback(
    (index = currentPageIndex) => {
      if (!isOwnerMode || pages.length >= MAX_PAGES) return;
      const source = pages[index];
      if (!source || source.type === 'toc') return;

      const cloned = {
        ...source,
        id: createPageId(),
        style: { ...source.style },
        headings: [...(source.headings || [])],
        drawingJson: source.drawingJson
          ? JSON.parse(JSON.stringify(source.drawingJson))
          : null,
        updatedAt: Date.now(),
      };

      const insertAt = index + 1;
      const nextPages = [
        ...pages.slice(0, insertAt),
        cloned,
        ...pages.slice(insertAt),
      ];
      applyPageStructureChange(nextPages, insertAt, { addedIds: [cloned.id] });
    },
    [applyPageStructureChange, currentPageIndex, isOwnerMode, pages]
  );

  const handleDeletePage = useCallback(
    (index = currentPageIndex) => {
      if (!isOwnerMode || pages.length <= 2) return;
      const target = pages[index];
      if (!target || target.type === 'toc') return;

      const nextPages = pages.filter((_, idx) => idx !== index);
      const nextIdx =
        index === currentPageIndex
          ? Math.min(index, nextPages.length - 1)
          : currentPageIndex > index
          ? currentPageIndex - 1
          : currentPageIndex;

      applyPageStructureChange(nextPages, nextIdx, { deletedIds: [target.id] });
    },
    [applyPageStructureChange, currentPageIndex, isOwnerMode, pages]
  );

  const handleReorderPages = useCallback(
    (fromIdx, toIdx) => {
      if (!isOwnerMode) return;
      if (fromIdx === toIdx || fromIdx <= 0 || toIdx <= 0) return;
      if (fromIdx >= pages.length || toIdx >= pages.length) return;

      const nextPages = [...pages];
      const [moved] = nextPages.splice(fromIdx, 1);
      nextPages.splice(toIdx, 0, moved);

      let nextCurrent = currentPageIndex;
      if (currentPageIndex === fromIdx) {
        nextCurrent = toIdx;
      } else if (fromIdx < currentPageIndex && toIdx >= currentPageIndex) {
        nextCurrent = currentPageIndex - 1;
      } else if (fromIdx > currentPageIndex && toIdx <= currentPageIndex) {
        nextCurrent = currentPageIndex + 1;
      }

      applyPageStructureChange(nextPages, nextCurrent);
    },
    [applyPageStructureChange, currentPageIndex, isOwnerMode, pages]
  );

  const handleTocChange = useCallback(
    (nextItems) => {
      if (!isOwnerMode) return;
      setToc((prev) => ({ ...prev, items: nextItems, updatedAt: Date.now() }));
      scheduleAutoSave({ tocChanged: true });
    },
    [isOwnerMode, scheduleAutoSave]
  );

  const handleTitleChange = useCallback(
    (title) => {
      if (!isOwnerMode) return;
      setNotebook((prev) => ({ ...prev, title, updatedAt: Date.now() }));
      scheduleAutoSave({ notebookChanged: true });
    },
    [isOwnerMode, scheduleAutoSave]
  );

  const handleUpdateSettings = useCallback(
    (updates) => {
      setNotebook((prev) => ({
        ...prev,
        settings: { ...(prev.settings || {}), ...updates },
        updatedAt: Date.now(),
      }));
      if (isOwnerMode) {
        scheduleAutoSave({ notebookChanged: true });
      }
    },
    [isOwnerMode, scheduleAutoSave]
  );

  const handleVerifyPin = async (pin) => {
    const token = await verifyOwnerPin(pin);
    setOwnerToken(token);
  };

  const handleLockOwnerMode = () => {
    setStoredOwnerToken('');
    setOwnerToken('');
    setMode('text');
    setIsPageStyleOpen(false);
  };

  const handleImportBackupBundle = async (bundle) => {
    if (!cloudConfigured) {
      await saveFullBundle(bundle.notebook, bundle.pages, bundle.toc);
      setNotebook(bundle.notebook);
      setPages(bundle.pages);
      setToc(bundle.toc || { id: 'default', items: [] });
      setCurrentPageIndex(bundle.pages.length > 1 ? 1 : 0);
      return;
    }
    await runCloudMigration(bundle, ownerToken, true);
    setNotebook(bundle.notebook);
    setPages(bundle.pages);
    setToc(bundle.toc || { id: 'default', items: [] });
    setCurrentPageIndex(bundle.pages.length > 1 ? 1 : 0);
  };

  if (fatalLoadError) {
    return (
      <div className="pp-loading-screen">
        <div className="pp-loading-card pp-fatal-card">
          <h3>Unable to Load Shared Notebook</h3>
          <p className="pp-fatal-msg">{fatalLoadError}</p>
          <div className="pp-fatal-actions">
            <button type="button" className="pp-primary-btn" onClick={loadFromCloudOrLocal}>
              Retry Connection
            </button>
            <button
              type="button"
              className="pp-secondary-btn"
              style={{ width: 'auto' }}
              onClick={async () => {
                const cached = await readExistingLocalNotebook();
                if (cached) {
                  setNotebook(cached.notebook);
                  setPages(cached.pages);
                  setToc(cached.toc);
                  setCurrentPageIndex(cached.pages.length > 1 ? 1 : 0);
                  setFatalLoadError('');
                  setInfoBanner('Viewing offline cached copy (Read-Only until reconnected).');
                  setIsLoaded(true);
                }
              }}
            >
              View Offline Cache
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isLoaded || !notebook || pages.length === 0) {
    return (
      <div className="pp-loading-screen">
        <div className="pp-loading-card">
          <div className="pp-loading-spinner" />
          <p>
            {cloudConfigured
              ? 'Loading shared PinkPages notebook from cloud…'
              : 'Opening your PinkPages study notebook…'}
          </p>
        </div>
      </div>
    );
  }

  const currentPage = pages[currentPageIndex] || pages[0];

  return (
    <div className="pp-app-shell">
      {infoBanner && (
        <div className="pp-info-banner" role="status">
          <span>{infoBanner}</span>
          {cloudConfigured && !isOwnerMode && (
            <button
              type="button"
              className="pp-banner-btn"
              onClick={() => setIsPinModalOpen(true)}
            >
              Unlock Owner Mode
            </button>
          )}
        </div>
      )}

      {pendingLocalMigration && !cloudIsEmpty && isOwnerMode && (
        <div className="pp-info-banner" role="status">
          <span>
            Found {pendingLocalMigration.pages.length} unmigrated local pages in this browser&apos;s IndexedDB.
          </span>
          <div className="pp-banner-actions">
            <button
              type="button"
              className="pp-banner-btn"
              disabled={isMigrating}
              onClick={async () => {
                await runCloudMigration(pendingLocalMigration, ownerToken, true);
                setNotebook(pendingLocalMigration.notebook);
                setPages(pendingLocalMigration.pages);
                setToc(pendingLocalMigration.toc);
              }}
            >
              {isMigrating ? 'Migrating…' : 'Upload Local Notebook to Cloud'}
            </button>
            <button
              type="button"
              className="pp-banner-btn is-ghost"
              onClick={async () => {
                await setCloudMigrationMeta({ migrated: true, dismissedAt: Date.now() });
                await saveFullBundle(notebook, pages, toc);
                setPendingLocalMigration(null);
              }}
            >
              Keep Cloud Version
            </button>
          </div>
        </div>
      )}

      {conflictBanner && (
        <div className="pp-error-banner pp-conflict-banner" role="alert">
          <span>{conflictBanner.message}</span>
          <div className="pp-banner-actions">
            <button
              type="button"
              className="pp-banner-btn"
              onClick={() => {
                dirtyRef.current.notebookDirty = false;
                dirtyRef.current.tocDirty = false;
                dirtyRef.current.dirtyPageIds.clear();
                dirtyRef.current.deletedPageIds.clear();
                loadFromCloudOrLocal();
              }}
            >
              Reload Latest from Cloud
            </button>
            {isOwnerMode && (
              <button
                type="button"
                className="pp-banner-btn is-ghost"
                onClick={() => commitSave(true)}
              >
                Overwrite with My Edits
              </button>
            )}
          </div>
        </div>
      )}

      {/* Minimal Notebook-First Header */}
      <header className="pp-minimal-header">
        <div className="pp-minimal-left">
          <div className="pp-brand-icon pp-brand-icon-sm">
            <BookHeart size={15} />
          </div>
          <span className="pp-brand-name pp-brand-name-sm">PinkPages</span>
          <span className="pp-topbar-divider" />
          <span className="pp-minimal-title" title={notebook.title}>
            {notebook.title}
          </span>
        </div>

        <div className="pp-minimal-right">
          {!isOwnerMode && cloudConfigured ? (
            <button
              type="button"
              className="pp-owner-btn is-locked"
              onClick={() => setIsPinModalOpen(true)}
              title="Unlock Owner Mode to edit"
            >
              <Lock size={12} />
              <span>Unlock</span>
            </button>
          ) : (
            <>
              <span
                className={`pp-save-badge ${
                  saveStatus === 'saving'
                    ? 'is-saving'
                    : saveStatus === 'unsaved' || saveStatus === 'offline'
                    ? 'is-unsaved'
                    : saveStatus === 'error'
                    ? 'is-error'
                    : 'is-saved'
                }`}
                title={saveError || 'Sync status'}
              >
                {saveStatus === 'saving' ? (
                  <Loader2 size={12} className="pp-spin" />
                ) : saveStatus === 'offline' ? (
                  <WifiOff size={12} />
                ) : saveStatus === 'error' ? (
                  <AlertTriangle size={12} />
                ) : saveStatus === 'unsaved' ? (
                  <span className="pp-unsaved-dot" />
                ) : (
                  <CheckCircle2 size={12} />
                )}
                <span className="pp-min-status-text">
                  {saveStatus === 'saving'
                    ? 'Saving'
                    : saveStatus === 'offline'
                    ? 'Offline'
                    : saveStatus === 'unsaved'
                    ? 'Unsaved'
                    : saveStatus === 'error'
                    ? 'Error'
                    : 'Saved'}
                </span>
              </span>

              {(saveStatus === 'unsaved' || saveStatus === 'error') && (
                <button
                  type="button"
                  className="pp-save-btn pp-save-btn-sm"
                  onClick={() => commitSave(false)}
                  title="Save now (Ctrl+S)"
                >
                  <Save size={13} />
                  <span>Save</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            className={`pp-panel-toggle-btn ${isSidePanelOpen ? 'is-open' : ''}`}
            onClick={() => setIsSidePanelOpen((v) => !v)}
            aria-expanded={isSidePanelOpen}
            title={isSidePanelOpen ? 'Hide Tools Panel' : 'Open Tools, Pages, Search & Settings'}
          >
            {isSidePanelOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
            <span>{isSidePanelOpen ? 'Hide Tools' : 'Tools'}</span>
          </button>
        </div>
      </header>

      <div className="pp-workspace">
        <NotebookStage
          page={currentPage}
          pageNumber={currentPageIndex + 1}
          totalPages={pages.length}
          notebookSettings={notebook.settings}
          tocItems={toc.items}
          mode={mode}
          readOnly={!isOwnerMode}
          searchMatchTerm={searchMatchTerm}
          onEditorReady={setEditor}
          onPageContentChange={handlePageContentChange}
          onPageDrawingChange={handlePageDrawingChange}
          drawingLayerRef={drawingLayerRef}
          drawTool={drawTool}
          drawStrokeColor={drawStrokeColor}
          drawFillColor={drawFillColor}
          drawBrushSize={drawBrushSize}
          drawOpacity={drawOpacity}
          onDrawHistoryStateChange={setDrawHistoryState}
          onTocChange={handleTocChange}
          onNavigateToPage={navigateToPage}
          onPrevPage={() => navigateToPage(currentPageIndex)}
          onNextPage={() => navigateToPage(currentPageIndex + 2)}
          onAddPageAfter={() => handleAddPage(currentPageIndex)}
          onDuplicateCurrentPage={() => handleDuplicatePage(currentPageIndex)}
          onDeleteCurrentPage={() => handleDeletePage(currentPageIndex)}
          onOpenPageStyle={() => setIsPageStyleOpen((v) => !v)}
          flipTransition={flipTransition}
          onFlipComplete={() => setFlipTransition(null)}
          sheetRef={sheetRef}
        />

        <SidePanel
          isOpen={isSidePanelOpen}
          activeTab={sidePanelTab}
          onTabChange={setSidePanelTab}
          onClose={() => setIsSidePanelOpen(false)}
          notebookTitle={notebook.title}
          onTitleChange={handleTitleChange}
          editor={editor}
          mode={mode}
          onModeChange={(nextMode) => {
            if (!isOwnerMode) return;
            setMode(nextMode);
            setIsPageStyleOpen(false);
          }}
          isTocPage={currentPage.type === 'toc'}
          readOnly={!isOwnerMode}
          onOpenUnlockModal={() => setIsPinModalOpen(true)}
          drawTool={drawTool}
          onDrawToolChange={setDrawTool}
          drawStrokeColor={drawStrokeColor}
          onDrawStrokeColorChange={(c) => {
            setDrawStrokeColor(c);
            drawingLayerRef.current?.applyStyleToSelection({ strokeColor: c });
          }}
          drawFillColor={drawFillColor}
          onDrawFillColorChange={(c) => {
            setDrawFillColor(c);
            drawingLayerRef.current?.applyStyleToSelection({ fillColor: c });
          }}
          drawBrushSize={drawBrushSize}
          onDrawBrushSizeChange={(sz) => {
            setDrawBrushSize(sz);
            drawingLayerRef.current?.applyStyleToSelection({ brushSize: sz });
          }}
          drawOpacity={drawOpacity}
          onDrawOpacityChange={(op) => {
            setDrawOpacity(op);
            drawingLayerRef.current?.applyStyleToSelection({ opacity: op });
          }}
          drawHistoryState={drawHistoryState}
          onDrawUndo={() => drawingLayerRef.current?.undo()}
          onDrawRedo={() => drawingLayerRef.current?.redo()}
          onDrawDeleteSelected={() => drawingLayerRef.current?.deleteSelected()}
          onDrawClearAll={() => drawingLayerRef.current?.clearAll()}
          onTogglePageStyle={() => setIsPageStyleOpen((v) => !v)}
          isPageStyleOpen={isPageStyleOpen}
          pages={pages}
          currentPageIndex={currentPageIndex}
          onNavigateToPage={(pageNum, term) => {
            navigateToPage(pageNum, term);
            if (typeof window !== 'undefined' && window.innerWidth <= 767) {
              setIsSidePanelOpen(false);
            }
          }}
          onAddPage={handleAddPage}
          onDuplicatePage={handleDuplicatePage}
          onDeletePage={handleDeletePage}
          onReorderPages={handleReorderPages}
          tocItems={toc.items}
          searchInputRef={searchInputRef}
          saveStatus={saveStatus}
          saveError={saveError}
          isOwnerMode={isOwnerMode}
          isCloudConfigured={cloudConfigured}
          onLockOwnerMode={handleLockOwnerMode}
          onManualSave={() => commitSave(false)}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />

        {isPageStyleOpen && isOwnerMode && (
          <PageStylePopover
            styleConfig={currentPage.style}
            onUpdateStyle={handleUpdateCurrentPageStyle}
            onApplyToAll={handleApplyStyleToAllNotePages}
            onClose={() => setIsPageStyleOpen(false)}
          />
        )}
      </div>

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={notebook.settings}
        totalPages={pages.length}
        currentBundle={{ notebook, pages, toc }}
        isCloudConfigured={cloudConfigured}
        isOwnerMode={isOwnerMode}
        onUpdateSettings={handleUpdateSettings}
        onMigrateLocalToCloud={async (localBundle) => {
          await runCloudMigration(localBundle, ownerToken, true);
          setNotebook(localBundle.notebook);
          setPages(localBundle.pages);
          setToc(localBundle.toc || { id: 'default', items: [] });
          setCurrentPageIndex(localBundle.pages.length > 1 ? 1 : 0);
        }}
        onImportBackupBundle={handleImportBackupBundle}
        onOpenUnlockModal={() => setIsPinModalOpen(true)}
        onClose={() => setIsSettingsOpen(false)}
      />

      <OwnerPinModal
        isOpen={isPinModalOpen}
        onVerifyPin={handleVerifyPin}
        onClose={() => setIsPinModalOpen(false)}
      />
    </div>
  );
}
