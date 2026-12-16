import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  AlertTriangle,
  Copy,
  FileText,
  GripVertical,
  Hash,
  Layers,
  ListTree,
  Loader2,
  Lock,
  PenTool,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  Unlock,
  WifiOff,
  X,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
} from 'lucide-react';
import { MAX_PAGES } from '../constants/notebookDefaults';
import { buildPaperBackgroundStyles } from '../utils/paperStyles';
import { searchNotebook } from '../utils/searchUtils';
import { formatPageRange } from '../utils/tocUtils';
import LeftSidebar from './LeftSidebar';

export default function SidePanel({
  isOpen,
  activeTab,
  onTabChange,
  onClose,
  // Notebook & Title
  notebookTitle,
  onTitleChange,
  // Editor & Drawing props (passed to LeftSidebar controls)
  editor,
  mode,
  onModeChange,
  isTocPage,
  readOnly,
  onOpenUnlockModal,
  drawTool,
  onDrawToolChange,
  drawStrokeColor,
  onDrawStrokeColorChange,
  drawFillColor,
  onDrawFillColorChange,
  drawBrushSize,
  onDrawBrushSizeChange,
  drawOpacity,
  onDrawOpacityChange,
  drawHistoryState,
  onDrawUndo,
  onDrawRedo,
  onDrawDeleteSelected,
  onDrawClearAll,
  onTogglePageStyle,
  isPageStyleOpen,
  // Pages & Navigator props
  pages,
  currentPageIndex,
  onNavigateToPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onReorderPages,
  // TOC & Search props
  tocItems,
  searchInputRef,
  // Sync, Save & Owner props
  saveStatus,
  saveError,
  isOwnerMode,
  isCloudConfigured,
  onLockOwnerMode,
  onManualSave,
  onOpenSettings,
}) {
  const [query, setQuery] = useState('');
  const [dragIndex, setDragIndex] = useState(null);
  const [draftTitle, setDraftTitle] = useState(notebookTitle);

  React.useEffect(() => {
    setDraftTitle(notebookTitle);
  }, [notebookTitle]);

  const searchResults = useMemo(() => {
    if (!query.trim()) return [];
    return searchNotebook({ query, pages, tocItems });
  }, [query, pages, tocItems]);

  const canAdd = pages.length < MAX_PAGES;

  const handleDrop = (targetIdx) => {
    if (dragIndex === null || dragIndex === targetIdx || dragIndex === 0 || targetIdx === 0) {
      setDragIndex(null);
      return;
    }
    onReorderPages(dragIndex, targetIdx);
    setDragIndex(null);
  };

  const getResultIcon = (kind) => {
    if (kind === 'page') return <Hash size={14} />;
    if (kind === 'toc') return <ListTree size={14} />;
    if (kind === 'heading') return <FileText size={14} />;
    return <FileText size={14} />;
  };

  const renderSyncBadge = () => {
    if (!isOwnerMode && isCloudConfigured) {
      return (
        <span className="pp-save-badge is-readonly">
          <Lock size={12} />
          <span>Public Read-Only</span>
        </span>
      );
    }
    if (saveStatus === 'saving') {
      return (
        <span className="pp-save-badge is-saving">
          <Loader2 size={13} className="pp-spin" />
          <span>Saving to cloud…</span>
        </span>
      );
    }
    if (saveStatus === 'offline') {
      return (
        <span className="pp-save-badge is-unsaved">
          <WifiOff size={13} />
          <span>Offline · Queued locally</span>
        </span>
      );
    }
    if (saveStatus === 'unsaved') {
      return (
        <span className="pp-save-badge is-unsaved">
          <span className="pp-unsaved-dot" />
          <span>Unsaved changes</span>
        </span>
      );
    }
    if (saveStatus === 'error') {
      return (
        <button
          type="button"
          className="pp-save-badge is-error pp-retry-badge-btn"
          onClick={onManualSave}
          title={saveError || 'Click to retry save'}
        >
          <AlertTriangle size={13} />
          <span>Save failed · Retry</span>
          <RefreshCw size={11} />
        </button>
      );
    }
    return (
      <span className="pp-save-badge is-saved">
        <CheckCircle2 size={13} />
        <span>{isCloudConfigured ? 'Synced to Supabase' : 'Saved locally'}</span>
      </span>
    );
  };

  const tabs = [
    { id: 'tools', label: 'Tools', icon: PenTool },
    { id: 'pages', label: 'Pages', icon: Layers },
    { id: 'toc', label: 'Index', icon: ListTree },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'sync', label: 'Sync', icon: Settings },
  ];

  return (
    <>
      {isOpen && (
        <div
          className="pp-sidepanel-backdrop"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`pp-right-panel ${isOpen ? 'is-open' : 'is-collapsed'}`}
        aria-label="Notebook Tools Panel"
        aria-hidden={!isOpen}
      >
        {/* Panel Header */}
        <div className="pp-panel-header">
          <span className="pp-panel-title">Notebook Tools</span>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            title="Collapse panel (expand notebook)"
            aria-label="Close tools panel"
          >
            <X size={16} />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="pp-panel-tabs" role="tablist">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`pp-panel-tab ${active ? 'is-active' : ''}`}
                onClick={() => onTabChange(tab.id)}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Section Content */}
        <div className="pp-panel-body">
          {activeTab === 'tools' && (
            <div className="pp-panel-tools-wrap">
              <LeftSidebar
                embedded
                editor={editor}
                mode={mode}
                onModeChange={onModeChange}
                isTocPage={isTocPage}
                readOnly={readOnly}
                onOpenUnlockModal={onOpenUnlockModal}
                drawTool={drawTool}
                onDrawToolChange={onDrawToolChange}
                drawStrokeColor={drawStrokeColor}
                onDrawStrokeColorChange={onDrawStrokeColorChange}
                drawFillColor={drawFillColor}
                onDrawFillColorChange={onDrawFillColorChange}
                drawBrushSize={drawBrushSize}
                onDrawBrushSizeChange={onDrawBrushSizeChange}
                drawOpacity={drawOpacity}
                onDrawOpacityChange={onDrawOpacityChange}
                drawHistoryState={drawHistoryState}
                onDrawUndo={onDrawUndo}
                onDrawRedo={onDrawRedo}
                onDrawDeleteSelected={onDrawDeleteSelected}
                onDrawClearAll={onDrawClearAll}
                onTogglePageStyle={onTogglePageStyle}
                isPageStyleOpen={isPageStyleOpen}
              />
            </div>
          )}

          {activeTab === 'pages' && (
            <div className="pp-panel-section-pad">
              <div className="pp-panel-row-head">
                <div>
                  <strong>Pages</strong>
                  <div className="pp-drawer-sub">
                    {pages.length} of {MAX_PAGES} pages
                  </div>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    className="pp-primary-btn"
                    disabled={!canAdd}
                    onClick={() => onAddPage(currentPageIndex)}
                  >
                    <Plus size={14} />
                    <span>New Page</span>
                  </button>
                )}
              </div>

              <div className="pp-panel-pages-list">
                {pages.map((page, index) => {
                  const pageNum = index + 1;
                  const isActive = index === currentPageIndex;
                  const isToc = page.type === 'toc';
                  const title = isToc
                    ? 'Table of Contents'
                    : page.headings?.[0]?.text ||
                      (page.plainText ? page.plainText.slice(0, 42) : 'Blank Study Page');

                  return (
                    <div
                      key={page.id}
                      className={`pp-nav-card ${isActive ? 'is-active' : ''}`}
                      draggable={!isToc && !readOnly}
                      onDragStart={() => !readOnly && setDragIndex(index)}
                      onDragOver={(e) => !readOnly && e.preventDefault()}
                      onDrop={() => !readOnly && handleDrop(index)}
                      onClick={() => onNavigateToPage(pageNum)}
                    >
                      <div
                        className="pp-nav-thumb"
                        style={buildPaperBackgroundStyles(page.style)}
                      >
                        {isToc ? (
                          <BookMarked size={15} className="pp-nav-toc-icon" />
                        ) : (
                          <span className="pp-nav-thumb-lines">
                            {page.plainText ? page.plainText.slice(0, 50) : 'Empty'}
                          </span>
                        )}
                      </div>

                      <div className="pp-nav-meta">
                        <div className="pp-nav-title-row">
                          <span className="pp-nav-num">Page {pageNum}</span>
                          <span className="pp-nav-style-tag">
                            {page.style?.paperStyle || 'ruled'}
                          </span>
                        </div>
                        <div className="pp-nav-title">{title}</div>
                      </div>

                      {!isToc && !readOnly && (
                        <div
                          className="pp-nav-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="pp-drag-grip" title="Drag to reorder">
                            <GripVertical size={13} />
                          </span>
                          <button
                            type="button"
                            className="pp-mini-action"
                            disabled={index <= 1}
                            onClick={() => onReorderPages(index, index - 1)}
                            title="Move up"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="pp-mini-action"
                            disabled={index >= pages.length - 1}
                            onClick={() => onReorderPages(index, index + 1)}
                            title="Move down"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className="pp-mini-action"
                            disabled={!canAdd}
                            onClick={() => onDuplicatePage(index)}
                            title="Duplicate"
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            className="pp-mini-action is-danger"
                            disabled={pages.length <= 2}
                            onClick={() => onDeletePage(index)}
                            title="Delete"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'toc' && (
            <div className="pp-panel-section-pad">
              <div className="pp-panel-row-head">
                <div>
                  <strong>Table of Contents</strong>
                  <div className="pp-drawer-sub">Quick topic jump</div>
                </div>
                <button
                  type="button"
                  className="pp-secondary-btn"
                  style={{ width: 'auto', padding: '5px 10px' }}
                  onClick={() => onNavigateToPage(1)}
                >
                  <span>Open Page 1</span>
                </button>
              </div>

              {(!tocItems || tocItems.length === 0) && (
                <div className="pp-search-empty">
                  No topics yet. Open Page 1 to add Table of Contents entries.
                </div>
              )}

              <div className="pp-panel-toc-list">
                {(tocItems || []).map((item, idx) => (
                  <div key={item.id} className="pp-panel-toc-group">
                    <button
                      type="button"
                      className="pp-panel-toc-item"
                      onClick={() => onNavigateToPage(item.startPage || 1)}
                    >
                      <span className="pp-toc-index">{idx + 1}.</span>
                      <span className="pp-panel-toc-name">{item.title}</span>
                      <span className="pp-search-page-pill">
                        {formatPageRange(item.startPage, item.endPage)}
                      </span>
                      <ArrowUpRight size={13} />
                    </button>
                    {(item.children || []).map((child, cIdx) => (
                      <button
                        key={child.id}
                        type="button"
                        className="pp-panel-toc-item is-child"
                        onClick={() => onNavigateToPage(child.startPage || 1)}
                      >
                        <span className="pp-toc-index">
                          {idx + 1}.{cIdx + 1}
                        </span>
                        <span className="pp-panel-toc-name">{child.title}</span>
                        <span className="pp-search-page-pill">
                          {formatPageRange(child.startPage, child.endPage)}
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'search' && (
            <div className="pp-panel-section-pad">
              <div className="pp-search-box">
                <Search size={15} className="pp-search-icon" />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="pp-search-input"
                  placeholder="Page #, topic, heading, or text…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchResults.length > 0) {
                      e.preventDefault();
                      const top = searchResults[0];
                      onNavigateToPage(top.pageNumber, top.matchTerm || '');
                    }
                  }}
                />
                {query && (
                  <button
                    type="button"
                    className="pp-search-clear"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {query.trim() ? (
                searchResults.length === 0 ? (
                  <div className="pp-search-empty">
                    No matches found for “{query}”.
                  </div>
                ) : (
                  <div className="pp-panel-search-results">
                    {searchResults.map((res) => (
                      <button
                        key={res.key}
                        type="button"
                        className="pp-search-item"
                        onClick={() =>
                          onNavigateToPage(res.pageNumber, res.matchTerm || '')
                        }
                      >
                        <div className="pp-search-item-top">
                          <span className="pp-search-item-kind">
                            {getResultIcon(res.kind)}
                            <span>{res.heading}</span>
                          </span>
                          <span className="pp-search-page-pill">
                            Page {res.pageNumber}
                          </span>
                        </div>
                        {res.snippet && (
                          <div className="pp-search-item-snippet">{res.snippet}</div>
                        )}
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <div className="pp-search-empty">
                  Search by page number (e.g. “2”), TOC topic, heading, or any keyword across all {pages.length} pages.
                </div>
              )}
            </div>
          )}

          {activeTab === 'sync' && (
            <div className="pp-panel-section-pad" style={{ gap: 12 }}>
              <div className="pp-tool-section">
                <div className="pp-section-title">Notebook Title</div>
                <input
                  type="text"
                  className="pp-toc-input"
                  value={draftTitle}
                  disabled={!isOwnerMode}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onBlur={() => {
                    const cleaned = draftTitle.trim() || 'PinkPages Study Notebook';
                    if (cleaned !== notebookTitle) onTitleChange(cleaned);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              </div>

              <div className="pp-tool-section">
                <div className="pp-section-title">Save &amp; Cloud Sync</div>
                <div>{renderSyncBadge()}</div>
                {saveError && <div className="pp-pin-error">{saveError}</div>}
                {isOwnerMode && (
                  <button
                    type="button"
                    className="pp-save-btn"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={onManualSave}
                  >
                    <Save size={14} />
                    <span>Save Now (Ctrl+S)</span>
                  </button>
                )}
              </div>

              {isCloudConfigured && (
                <div className="pp-tool-section">
                  <div className="pp-section-title">Access Control</div>
                  {isOwnerMode ? (
                    <button
                      type="button"
                      className="pp-owner-btn is-unlocked"
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={onLockOwnerMode}
                    >
                      <Unlock size={14} />
                      <span>Owner Mode Active (Click to Lock)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="pp-owner-btn is-locked"
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={onOpenUnlockModal}
                    >
                      <Lock size={14} />
                      <span>Unlock Owner Mode with PIN</span>
                    </button>
                  )}
                </div>
              )}

              <div className="pp-tool-section">
                <div className="pp-section-title">Preferences &amp; Migration</div>
                {!readOnly && (
                  <button
                    type="button"
                    className="pp-secondary-btn"
                    onClick={onTogglePageStyle}
                  >
                    <SlidersHorizontal size={14} />
                    <span>Customize Page Paper Style</span>
                  </button>
                )}
                <button
                  type="button"
                  className="pp-secondary-btn"
                  onClick={onOpenSettings}
                >
                  <Settings size={14} />
                  <span>Notebook Settings &amp; Migration</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
