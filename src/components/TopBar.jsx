import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookHeart,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Save,
  Search,
  Settings,
  X,
  BookOpen,
  FileText,
  Hash,
  ListTree,
  Layers,
} from 'lucide-react';
import { searchNotebook } from '../utils/searchUtils';

export default function TopBar({
  notebookTitle,
  onTitleChange,
  pages,
  tocItems,
  currentPageNumber,
  totalPages,
  saveStatus,
  saveError,
  onManualSave,
  onNavigateToPage,
  onOpenNavigator,
  onOpenSettings,
  searchInputRef,
}) {
  const [query, setQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(notebookTitle);
  const searchWrapRef = useRef(null);

  useEffect(() => {
    setDraftTitle(notebookTitle);
  }, [notebookTitle]);

  const searchResults = useMemo(() => {
    if (!query.trim()) return [];
    return searchNotebook({ query, pages, tocItems });
  }, [query, pages, tocItems]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const commitTitle = () => {
    setIsEditingTitle(false);
    const cleaned = draftTitle.trim() || 'PinkPages Study Notebook';
    setDraftTitle(cleaned);
    if (cleaned !== notebookTitle) {
      onTitleChange(cleaned);
    }
  };

  const handleSelectResult = (res) => {
    setIsSearchOpen(false);
    onNavigateToPage(res.pageNumber, res.matchTerm || '');
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter' && searchResults.length > 0) {
      e.preventDefault();
      handleSelectResult(searchResults[0]);
    } else if (e.key === 'Escape') {
      setIsSearchOpen(false);
      e.currentTarget.blur();
    }
  };

  const renderSaveBadge = () => {
    if (saveStatus === 'saving') {
      return (
        <span className="pp-save-badge is-saving" title="Saving changes to IndexedDB">
          <Loader2 size={13} className="pp-spin" />
          <span>Saving...</span>
        </span>
      );
    }
    if (saveStatus === 'unsaved') {
      return (
        <span className="pp-save-badge is-unsaved" title="You have pending unsaved changes">
          <span className="pp-unsaved-dot" />
          <span>Unsaved changes</span>
        </span>
      );
    }
    if (saveStatus === 'error') {
      return (
        <span
          className="pp-save-badge is-error"
          title={saveError || 'Failed to save to local storage'}
        >
          <AlertTriangle size={13} />
          <span>Save failed</span>
        </span>
      );
    }
    return (
      <span className="pp-save-badge is-saved" title="All changes saved locally in IndexedDB">
        <CheckCircle2 size={13} />
        <span>Saved</span>
      </span>
    );
  };

  const getResultIcon = (kind) => {
    if (kind === 'page') return <Hash size={14} />;
    if (kind === 'toc') return <ListTree size={14} />;
    if (kind === 'heading') return <BookOpen size={14} />;
    return <FileText size={14} />;
  };

  return (
    <header className="pp-topbar">
      <div className="pp-topbar-left">
        <div className="pp-brand" title="PinkPages Personal Study Notebook">
          <div className="pp-brand-icon">
            <BookHeart size={18} />
          </div>
          <span className="pp-brand-name">PYAR PAGES</span>
        </div>

        <span className="pp-topbar-divider" />

        {isEditingTitle ? (
          <input
            type="text"
            className="pp-title-input"
            value={draftTitle}
            autoFocus
            maxLength={80}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') {
                setDraftTitle(notebookTitle);
                setIsEditingTitle(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="pp-title-btn"
            onClick={() => setIsEditingTitle(true)}
            title="Click to rename notebook"
          >
            {notebookTitle}
          </button>
        )}
      </div>

      <div className="pp-topbar-center" ref={searchWrapRef}>
        <div className="pp-search-box">
          <Search size={15} className="pp-search-icon" />
          <input
            ref={searchInputRef}
            type="text"
            className="pp-search-input"
            placeholder="Search page #, topic, heading, or notes… (Ctrl+F)"
            value={query}
            onFocus={() => setIsSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onKeyDown={handleSearchKeyDown}
            aria-label="Search notebook"
          />
          {query && (
            <button
              type="button"
              className="pp-search-clear"
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {isSearchOpen && query.trim() && (
          <div className="pp-search-dropdown" role="listbox">
            {searchResults.length === 0 ? (
              <div className="pp-search-empty">
                No matching pages, topics, or notes found for “{query}”.
              </div>
            ) : (
              <>
                <div className="pp-search-header">
                  <span>{searchResults.length} match{searchResults.length === 1 ? '' : 'es'}</span>
                  <span className="pp-search-hint">Press Enter for top match</span>
                </div>
                <div className="pp-search-list">
                  {searchResults.map((res) => (
                    <button
                      key={res.key}
                      type="button"
                      className="pp-search-item"
                      onClick={() => handleSelectResult(res)}
                    >
                      <div className="pp-search-item-top">
                        <span className="pp-search-item-kind">
                          {getResultIcon(res.kind)}
                          <span>{res.heading}</span>
                        </span>
                        <span className="pp-search-page-pill">Page {res.pageNumber}</span>
                      </div>
                      {res.snippet && (
                        <div className="pp-search-item-snippet">{res.snippet}</div>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <div className="pp-topbar-right">
        <button
          type="button"
          className="pp-page-pill-btn"
          onClick={onOpenNavigator}
          title="Open Page Navigator (manage, reorder & jump pages)"
        >
          <Layers size={14} />
          <span>
            Page <strong>{currentPageNumber}</strong> / {totalPages}
          </span>
        </button>

        {renderSaveBadge()}

        <button
          type="button"
          className="pp-save-btn"
          onClick={onManualSave}
          title="Save now (Ctrl+S)"
        >
          <Save size={14} />
          <span>Save</span>
        </button>

        <button
          type="button"
          className="pp-icon-btn"
          onClick={onOpenSettings}
          title="Notebook Settings"
          aria-label="Notebook Settings"
        >
          <Settings size={17} />
        </button>
      </div>
    </header>
  );
}
