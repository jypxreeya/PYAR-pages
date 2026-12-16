import React, { useState } from 'react';
import {
  X,
  Plus,
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  GripVertical,
  BookMarked,
} from 'lucide-react';
import { MAX_PAGES } from '../constants/notebookDefaults';
import { buildPaperBackgroundStyles } from '../utils/paperStyles';

export default function PageNavigatorDrawer({
  isOpen,
  pages,
  currentPageIndex,
  readOnly = false,
  onClose,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onReorderPages,
}) {
  const [dragIndex, setDragIndex] = useState(null);

  if (!isOpen) return null;

  const canAdd = pages.length < MAX_PAGES;

  const handleDrop = (targetIdx) => {
    if (dragIndex === null || dragIndex === targetIdx) {
      setDragIndex(null);
      return;
    }
    // Keep TOC page pinned at Page 1
    if (dragIndex === 0 || targetIdx === 0) {
      setDragIndex(null);
      return;
    }
    onReorderPages(dragIndex, targetIdx);
    setDragIndex(null);
  };

  return (
    <div className="pp-drawer-backdrop" onClick={onClose}>
      <aside
        className="pp-navigator-drawer"
        onClick={(e) => e.stopPropagation()}
        aria-label="Page Navigator"
      >
        <div className="pp-drawer-header">
          <div>
            <h3>Page Navigator</h3>
            <p className="pp-drawer-sub">
              {pages.length} of {MAX_PAGES} pages used
            </p>
          </div>
          <div className="pp-drawer-header-actions">
            {!readOnly && (
              <button
                type="button"
                className="pp-primary-btn"
                disabled={!canAdd}
                onClick={() => onAddPage(currentPageIndex)}
                title={canAdd ? 'Add page after current' : `Maximum ${MAX_PAGES} pages reached`}
              >
                <Plus size={14} />
                <span>New Page</span>
              </button>
            )}
            <button
              type="button"
              className="pp-icon-btn"
              onClick={onClose}
              aria-label="Close navigator"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="pp-navigator-list">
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
                onClick={() => {
                  onSelectPage(pageNum);
                  onClose();
                }}
              >
                <div
                  className="pp-nav-thumb"
                  style={buildPaperBackgroundStyles(page.style)}
                >
                  {isToc ? (
                    <BookMarked size={16} className="pp-nav-toc-icon" />
                  ) : (
                    <span className="pp-nav-thumb-lines">
                      {page.plainText ? page.plainText.slice(0, 60) : 'Empty'}
                    </span>
                  )}
                </div>

                <div className="pp-nav-meta">
                  <div className="pp-nav-title-row">
                    <span className="pp-nav-num">Page {pageNum}</span>
                    <span className="pp-nav-style-tag">{page.style?.paperStyle || 'ruled'}</span>
                  </div>
                  <div className="pp-nav-title">{title}</div>
                </div>

                <div
                  className="pp-nav-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  {!isToc && !readOnly && (
                    <>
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
                        title="Duplicate page"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        className="pp-mini-action is-danger"
                        disabled={pages.length <= 2}
                        onClick={() => onDeletePage(index)}
                        title="Delete page"
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
