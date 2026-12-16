import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FilePlus2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { MAX_PAGES } from '../constants/notebookDefaults';
import { buildPaperBackgroundStyles, getMarginConfig } from '../utils/paperStyles';
import RichTextLayer from '../editor/RichTextLayer';
import DrawingLayer from './DrawingLayer';
import TableOfContentsPage from './TableOfContentsPage';
import PageFlipOverlay from './PageFlipOverlay';

export default function NotebookStage({
  page,
  pageNumber,
  totalPages,
  notebookSettings,
  tocItems,
  mode,
  readOnly = false,
  searchMatchTerm,
  // Editor & drawing callbacks
  onEditorReady,
  onPageContentChange,
  onPageDrawingChange,
  drawingLayerRef,
  drawTool,
  drawStrokeColor,
  drawFillColor,
  drawBrushSize,
  drawOpacity,
  onDrawHistoryStateChange,
  // TOC callbacks
  onTocChange,
  // Navigation & page ops
  onNavigateToPage,
  onPrevPage,
  onNextPage,
  onAddPageAfter,
  onDuplicateCurrentPage,
  onDeleteCurrentPage,
  onOpenPageStyle,
  // PageFlip animation state
  flipTransition,
  onFlipComplete,
  sheetRef,
}) {
  const [pageJumpInput, setPageJumpInput] = useState(String(pageNumber));

  useEffect(() => {
    setPageJumpInput(String(pageNumber));
  }, [pageNumber]);

  const handleJumpSubmit = (e) => {
    e.preventDefault();
    const n = parseInt(pageJumpInput, 10);
    if (Number.isFinite(n)) {
      const clamped = Math.max(1, Math.min(totalPages, n));
      onNavigateToPage(clamped);
    } else {
      setPageJumpInput(String(pageNumber));
    }
  };

  const marginCfg = getMarginConfig(page?.style?.marginSize);
  const paperStyles = buildPaperBackgroundStyles(page?.style);
  const isToc = page?.type === 'toc';
  const showPageNumbers = notebookSettings?.showPageNumbers !== false;

  return (
    <main className="pp-main-stage">
      {/* Centered Realistic Notebook Sheet */}
      <div className="pp-book-wrapper">
        <div className="pp-book-stack-left" aria-hidden="true" />
        <div
          ref={sheetRef}
          className={`pp-notebook-sheet ${isToc ? 'is-toc-sheet' : ''}`}
          style={paperStyles}
        >
          {/* Decorative notebook margin hairline on ruled paper */}
          {page?.style?.paperStyle === 'ruled' && (
            <div className="pp-margin-rule" aria-hidden="true" />
          )}

          {/* Header strip inside sheet */}
          <div className="pp-sheet-header">
            <span className="pp-sheet-label">
              {isToc ? 'INDEX' : `STUDY NOTES · ${page?.style?.paperStyle?.toUpperCase() || 'RULED'}`}
            </span>
            {showPageNumbers && (
              <span className="pp-sheet-page-num">Page {pageNumber}</span>
            )}
          </div>

          {/* Content Area */}
          <div
            className="pp-sheet-body"
            style={{
              '--pp-pad-y': `${marginCfg.paddingY}px`,
              '--pp-pad-x': `${marginCfg.paddingX}px`,
            }}
          >
            {isToc ? (
              <TableOfContentsPage
                items={tocItems}
                totalPages={totalPages}
                readOnly={readOnly}
                onChangeItems={onTocChange}
                onNavigateToPage={(target) => onNavigateToPage(target)}
              />
            ) : (
              <RichTextLayer
                key={page.id}
                pageId={page.id}
                initialHtml={page.contentHtml}
                defaultFontFamily={notebookSettings?.defaultFontFamily}
                defaultFontSize={notebookSettings?.defaultFontSize}
                isDrawMode={mode === 'draw' && !readOnly}
                readOnly={readOnly}
                searchMatchTerm={searchMatchTerm}
                onEditorReady={onEditorReady}
                onContentChange={onPageContentChange}
              />
            )}

            {/* Fabric.js Drawing Layer positioned cleanly over the sheet body */}
            <DrawingLayer
              ref={drawingLayerRef}
              pageId={page.id}
              initialDrawingJson={page.drawingJson}
              isDrawMode={mode === 'draw' && !readOnly}
              activeTool={drawTool}
              strokeColor={drawStrokeColor}
              fillColor={drawFillColor}
              brushSize={drawBrushSize}
              opacity={drawOpacity}
              onDrawingChange={onPageDrawingChange}
              onHistoryStateChange={onDrawHistoryStateChange}
            />
          </div>

          {/* Realistic PageFlip 3D animation overlay during navigation */}
          <PageFlipOverlay
            flipTransition={flipTransition}
            onComplete={onFlipComplete}
          />
        </div>
        <div className="pp-book-stack-right" aria-hidden="true" />
      </div>

      {/* Bottom Page Navigation & Quick Page Controls */}
      <div className="pp-bottom-bar">
        <div className="pp-nav-controls">
          <button
            type="button"
            className="pp-nav-btn"
            disabled={pageNumber <= 1}
            onClick={onPrevPage}
            title="Previous Page"
          >
            <ChevronLeft size={16} />
            <span>Prev</span>
          </button>

          <form className="pp-page-jump-form" onSubmit={handleJumpSubmit}>
            <span className="pp-jump-label">Page</span>
            <input
              type="text"
              inputMode="numeric"
              className="pp-jump-input"
              value={pageJumpInput}
              onChange={(e) => setPageJumpInput(e.target.value)}
              onBlur={handleJumpSubmit}
              aria-label="Current page number"
            />
            <span className="pp-jump-total">of {totalPages}</span>
          </form>

          <button
            type="button"
            className="pp-nav-btn"
            disabled={pageNumber >= totalPages}
            onClick={onNextPage}
            title="Next Page"
          >
            <span>Next</span>
            <ChevronRight size={16} />
          </button>
        </div>

        {!readOnly && (
          <div className="pp-page-quick-actions">
            <button
              type="button"
              className="pp-quick-btn"
              disabled={totalPages >= MAX_PAGES}
              onClick={onAddPageAfter}
              title="Add new page after current (max 250)"
            >
              <FilePlus2 size={14} />
              <span>Add Page</span>
            </button>
            {!isToc && (
              <>
                <button
                  type="button"
                  className="pp-quick-btn"
                  disabled={totalPages >= MAX_PAGES}
                  onClick={onDuplicateCurrentPage}
                  title="Duplicate this page"
                >
                  <Copy size={14} />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  className="pp-quick-btn is-danger"
                  disabled={totalPages <= 2}
                  onClick={onDeleteCurrentPage}
                  title="Delete this page"
                >
                  <Trash2 size={14} />
                  <span>Delete</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="pp-quick-btn"
              onClick={onOpenPageStyle}
              title="Customize page paper style"
            >
              <SlidersHorizontal size={14} />
              <span>Paper</span>
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
