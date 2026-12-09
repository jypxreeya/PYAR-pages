import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_NOTEBOOK_SETTINGS,
  MAX_PAGES,
  createDefaultPage,
  createPageId,
  createStarterNotebookData,
} from './constants/notebookDefaults';
import { loadNotebookState, saveNotebookChanges } from './storage/notebookDb';
import { extractIndexMetadataFromHtml } from './utils/searchUtils';
import { remapTocForPageOrderChange } from './utils/tocUtils';

import TopBar from './components/TopBar';
import LeftSidebar from './components/LeftSidebar';
import NotebookStage from './components/NotebookStage';
import PageStylePopover from './components/PageStylePopover';
import PageNavigatorDrawer from './components/PageNavigatorDrawer';
import SettingsModal from './components/SettingsModal';

export default function App() {
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [notebook, setNotebook] = useState(null);
  const [pages, setPages] = useState([]);
  const [toc, setToc] = useState({ id: 'default', items: [] });
  const [currentPageIndex, setCurrentPageIndex] = useState(0);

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

  // UI overlays
  const [isPageStyleOpen, setIsPageStyleOpen] = useState(false);
  const [isNavigatorOpen, setIsNavigatorOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [searchMatchTerm, setSearchMatchTerm] = useState('');
  const [flipTransition, setFlipTransition] = useState(null);

  // Save state
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving' | 'unsaved' | 'error'
  const [saveError, setSaveError] = useState('');

  const drawingLayerRef = useRef(null);
  const searchInputRef = useRef(null);
  const sheetRef = useRef(null);
  const saveTimerRef = useRef(null);

  const latestRef = useRef({ notebook: null, pages: [], toc: null });
  latestRef.current = { notebook, pages, toc };

  const dirtyRef = useRef({
    notebookDirty: false,
    tocDirty: false,
    dirtyPageIds: new Set(),
    deletedPageIds: new Set(),
    revision: 0,
  });

  // Load from IndexedDB on startup
  useEffect(() => {
    let active = true;
    loadNotebookState()
      .then((data) => {
        if (!active) return;
        setNotebook({
          ...data.notebook,
          settings: {
            ...DEFAULT_NOTEBOOK_SETTINGS,
            ...(data.notebook.settings || {}),
          },
        });
        setPages(data.pages);
        setToc(data.toc || { id: 'default', items: [] });
        // Start on Page 2 (first note page) if available, or Page 1
        setCurrentPageIndex(data.pages.length > 1 ? 1 : 0);
        setSaveStatus('saved');
        setIsLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        const starter = createStarterNotebookData();
        setNotebook(starter.notebook);
        setPages(starter.pages);
        setToc(starter.toc);
        setCurrentPageIndex(1);
        setLoadError(
          err?.message ||
            'IndexedDB could not be initialized. Changes will stay in memory during this session.'
        );
        setSaveStatus('error');
        setSaveError('Local IndexedDB unavailable');
        setIsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const commitSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const dirty = dirtyRef.current;
    const { notebook: nb, pages: pgs, toc: tc } = latestRef.current;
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

    dirty.notebookDirty = false;
    dirty.tocDirty = false;
    dirty.dirtyPageIds.clear();
    dirty.deletedPageIds.clear();

    const pageMap = new Map(pgs.map((p) => [p.id, p]));
    const updatedPages = pageIdsToSave.map((id) => pageMap.get(id)).filter(Boolean);

    setSaveStatus('saving');
    setSaveError('');

    try {
      await saveNotebookChanges({
        notebook: saveNb,
        updatedPages,
        deletedPageIds: deletedIds,
        toc: saveTc,
      });

      if (dirtyRef.current.revision === startRevision) {
        setSaveStatus('saved');
      }
    } catch (err) {
      // Restore failed items so changes are never silently dropped
      if (saveNb) dirtyRef.current.notebookDirty = true;
      if (saveTc) dirtyRef.current.tocDirty = true;
      pageIdsToSave.forEach((id) => dirtyRef.current.dirtyPageIds.add(id));
      deletedIds.forEach((id) => dirtyRef.current.deletedPageIds.add(id));

      setSaveStatus('error');
      setSaveError(err?.message || 'Failed to persist changes to IndexedDB');
    }
  }, []);

  const scheduleAutoSave = useCallback(
    ({ notebookChanged = false, tocChanged = false, pageIds = [], deletedIds = [] } = {}) => {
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
    [commitSave]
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
        commitSave();
        return;
      }
      if (key === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (mode === 'draw') {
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
  }, [commitSave, mode]);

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
    [scheduleAutoSave]
  );

  // Page drawing change (Fabric)
  const handlePageDrawingChange = useCallback(
    (pageId, drawingJson) => {
      setPages((prev) =>
        prev.map((p) =>
          p.id === pageId ? { ...p, drawingJson, updatedAt: Date.now() } : p
        )
      );
      scheduleAutoSave({ pageIds: [pageId] });
    },
    [scheduleAutoSave]
  );

  // Page style update
  const handleUpdateCurrentPageStyle = useCallback(
    (styleUpdates) => {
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
    [currentPageIndex, pages, scheduleAutoSave]
  );

  const handleApplyStyleToAllNotePages = useCallback(() => {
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
  }, [currentPageIndex, pages, scheduleAutoSave]);

  // Add, Duplicate, Delete, Reorder pages (up to 250)
  const applyPageStructureChange = useCallback(
    (nextPages, nextIndex, { addedIds = [], deletedIds = [] } = {}) => {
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
    [notebook, pages, scheduleAutoSave, toc]
  );

  const handleAddPage = useCallback(
    (afterIndex = currentPageIndex) => {
      if (pages.length >= MAX_PAGES) return;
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
    [applyPageStructureChange, currentPageIndex, notebook?.settings?.defaultPageStyle, pages]
  );

  const handleDuplicatePage = useCallback(
    (index = currentPageIndex) => {
      if (pages.length >= MAX_PAGES) return;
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
    [applyPageStructureChange, currentPageIndex, pages]
  );

  const handleDeletePage = useCallback(
    (index = currentPageIndex) => {
      if (pages.length <= 2) return;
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
    [applyPageStructureChange, currentPageIndex, pages]
  );

  const handleReorderPages = useCallback(
    (fromIdx, toIdx) => {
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
    [applyPageStructureChange, currentPageIndex, pages]
  );

  const handleTocChange = useCallback(
    (nextItems) => {
      setToc((prev) => ({ ...prev, items: nextItems, updatedAt: Date.now() }));
      scheduleAutoSave({ tocChanged: true });
    },
    [scheduleAutoSave]
  );

  const handleTitleChange = useCallback(
    (title) => {
      setNotebook((prev) => ({ ...prev, title, updatedAt: Date.now() }));
      scheduleAutoSave({ notebookChanged: true });
    },
    [scheduleAutoSave]
  );

  const handleUpdateSettings = useCallback(
    (updates) => {
      setNotebook((prev) => ({
        ...prev,
        settings: { ...(prev.settings || {}), ...updates },
        updatedAt: Date.now(),
      }));
      scheduleAutoSave({ notebookChanged: true });
    },
    [scheduleAutoSave]
  );

  if (!isLoaded || !notebook || pages.length === 0) {
    return (
      <div className="pp-loading-screen">
        <div className="pp-loading-card">
          <div className="pp-loading-spinner" />
          <p>Opening your PYAR Pages study notebook…</p>
        </div>
      </div>
    );
  }

  const currentPage = pages[currentPageIndex] || pages[0];

  return (
    <div className="pp-app-shell">
      {loadError && (
        <div className="pp-error-banner" role="alert">
          {loadError}
        </div>
      )}

      <TopBar
        notebookTitle={notebook.title}
        onTitleChange={handleTitleChange}
        pages={pages}
        tocItems={toc.items}
        currentPageNumber={currentPageIndex + 1}
        totalPages={pages.length}
        saveStatus={saveStatus}
        saveError={saveError}
        onManualSave={commitSave}
        onNavigateToPage={navigateToPage}
        onOpenNavigator={() => setIsNavigatorOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        searchInputRef={searchInputRef}
      />

      <div className="pp-workspace">
        <LeftSidebar
          editor={editor}
          mode={mode}
          onModeChange={(nextMode) => {
            setMode(nextMode);
            setIsPageStyleOpen(false);
          }}
          isTocPage={currentPage.type === 'toc'}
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
        />

        <NotebookStage
          page={currentPage}
          pageNumber={currentPageIndex + 1}
          totalPages={pages.length}
          notebookSettings={notebook.settings}
          tocItems={toc.items}
          mode={mode}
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

        {isPageStyleOpen && (
          <PageStylePopover
            styleConfig={currentPage.style}
            onUpdateStyle={handleUpdateCurrentPageStyle}
            onApplyToAll={handleApplyStyleToAllNotePages}
            onClose={() => setIsPageStyleOpen(false)}
          />
        )}
      </div>

      <PageNavigatorDrawer
        isOpen={isNavigatorOpen}
        pages={pages}
        currentPageIndex={currentPageIndex}
        onClose={() => setIsNavigatorOpen(false)}
        onSelectPage={(pageNum) => navigateToPage(pageNum)}
        onAddPage={handleAddPage}
        onDuplicatePage={handleDuplicatePage}
        onDeletePage={handleDeletePage}
        onReorderPages={handleReorderPages}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={notebook.settings}
        totalPages={pages.length}
        onUpdateSettings={handleUpdateSettings}
        onClose={() => setIsSettingsOpen(false)}
      />
    </div>
  );
}
