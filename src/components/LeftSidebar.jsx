import React, { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowUpRight,
  Bold,
  Circle,
  Code2,
  Eraser,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  MousePointer2,
  Palette,
  PenTool,
  Pencil,
  Quote,
  Redo2,
  SlidersHorizontal,
  Spline,
  Square,
  Strikethrough,
  Subscript,
  Superscript,
  Table as TableIcon,
  Trash2,
  Triangle,
  Type,
  Underline,
  Undo2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  CODE_LANGUAGES,
  DRAW_COLOR_PRESETS,
  FONT_FAMILIES,
  FONT_SIZES,
  HIGHLIGHT_COLOR_PRESETS,
  LINE_SPACINGS,
  TEXT_COLOR_PRESETS,
} from '../constants/notebookDefaults';

export default function LeftSidebar({
  embedded = false,
  editor,
  mode,
  onModeChange,
  isTocPage,
  readOnly = false,
  onOpenUnlockModal,
  // Drawing state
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
  // Page style trigger
  onTogglePageStyle,
  isPageStyleOpen,
}) {
  const [, setTick] = useState(0);
  const [selectedCodeLang, setSelectedCodeLang] = useState('python');
  const [openColorPanel, setOpenColorPanel] = useState(null); // 'text' | 'highlight' | null
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [stickyFont, setStickyFont] = useState('');
  const [stickySize, setStickySize] = useState('');
  const [isMobileToolsOpen, setIsMobileToolsOpen] = useState(false);
  const ignoreNextSelSyncRef = React.useRef(false);

  // Re-render toolbar active states when TipTap selection or formatting changes
  useEffect(() => {
    if (!editor) return;
    setStickyFont('');
    setStickySize('');

    const onTx = () => setTick((t) => t + 1);
    const onSel = () => {
      if (ignoreNextSelSyncRef.current) {
        setTick((t) => t + 1);
        return;
      }
      const { selection } = editor.state;
      if (!selection.empty || selection.$from.parent.content.size > 0) {
        const attrs = editor.getAttributes('textStyle') || {};
        setStickyFont(attrs.fontFamily || '');
        setStickySize(attrs.fontSize || '');
      }
      setTick((t) => t + 1);
    };

    editor.on('selectionUpdate', onSel);
    editor.on('transaction', onTx);
    return () => {
      editor.off('selectionUpdate', onSel);
      editor.off('transaction', onTx);
    };
  }, [editor]);

  const keepSelection = (e) => e.preventDefault();

  const normalizeFontToken = (str) =>
    (str || '').replace(/['"]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

  const textAttrs = editor?.getAttributes('textStyle') || {};
  const rawFont = textAttrs.fontFamily || stickyFont || '';
  const matchedFontObj = FONT_FAMILIES.find(
    (f) =>
      f.value === rawFont ||
      normalizeFontToken(f.value) === normalizeFontToken(rawFont) ||
      normalizeFontToken(f.label) === normalizeFontToken(rawFont.split(',')[0])
  );
  const currentFont = matchedFontObj ? matchedFontObj.value : '';
  const currentSize = textAttrs.fontSize || stickySize || '';
  const currentColor = textAttrs.color || '#594450';

  const applyTypographyMark = ({ fontFamily, fontSize }) => {
    if (!editor) return;
    if (!editor.storage.pinkPagesTypingStyle) {
      editor.storage.pinkPagesTypingStyle = { fontFamily: null, fontSize: null };
    }
    if (fontFamily !== undefined) {
      editor.storage.pinkPagesTypingStyle.fontFamily = fontFamily || null;
      setStickyFont(fontFamily || '');
      if (fontFamily) {
        editor.chain().setFontFamily(fontFamily).run();
      } else {
        editor.chain().unsetFontFamily().run();
      }
    }
    if (fontSize !== undefined) {
      editor.storage.pinkPagesTypingStyle.fontSize = fontSize || null;
      setStickySize(fontSize || '');
      if (fontSize) {
        editor.chain().setFontSize(fontSize).run();
      } else {
        editor.chain().unsetFontSize().run();
      }
    }

    // Restore focus to editor without wiping storedMarks when selection is collapsed
    ignoreNextSelSyncRef.current = true;
    requestAnimationFrame(() => {
      if (!editor || editor.isDestroyed) {
        ignoreNextSelSyncRef.current = false;
        return;
      }
      editor.view.focus();
      if (editor.state.selection.empty) {
        const textStyleType = editor.schema.marks.textStyle;
        const pending = editor.storage.pinkPagesTypingStyle || {};
        if (textStyleType && (pending.fontFamily || pending.fontSize)) {
          const existing = editor.getAttributes('textStyle') || {};
          const merged = {
            ...existing,
            ...(pending.fontFamily ? { fontFamily: pending.fontFamily } : {}),
            ...(pending.fontSize ? { fontSize: pending.fontSize } : {}),
          };
          editor.view.dispatch(
            editor.state.tr.addStoredMark(textStyleType.create(merged))
          );
        }
      }
      ignoreNextSelSyncRef.current = false;
      setTick((t) => t + 1);
    });
  };

  const currentBlockType = editor?.isActive('heading', { level: 1 })
    ? 'h1'
    : editor?.isActive('heading', { level: 2 })
    ? 'h2'
    : editor?.isActive('heading', { level: 3 })
    ? 'h3'
    : 'p';

  const currentLineHeight =
    editor?.getAttributes('heading')?.lineHeight ||
    editor?.getAttributes('paragraph')?.lineHeight ||
    '';

  const handleBlockChange = (val) => {
    if (!editor) return;
    if (val === 'p') editor.chain().focus().setParagraph().run();
    if (val === 'h1') editor.chain().focus().toggleHeading({ level: 1 }).run();
    if (val === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
    if (val === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
  };

  const handleInsertCodeBlock = () => {
    if (!editor) return;
    editor.chain().focus().toggleCodeBlock({ language: selectedCodeLang }).run();
  };

  const handleApplyLink = (e) => {
    e.preventDefault();
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
    }
    setLinkPopoverOpen(false);
  };

  return (
    <aside
      className={`${embedded ? 'pp-embedded-tools' : 'pp-left-sidebar'} ${
        isMobileToolsOpen ? 'is-mobile-open' : ''
      }`}
      aria-label="Stationery Toolbar"
    >
      {/* Mobile Compact Header Row (hidden on >=768px or when embedded in SidePanel) */}
      {!embedded && (
        <div className="pp-mobile-toolbar-bar">
        <button
          type="button"
          className={`pp-mobile-tools-toggle ${isMobileToolsOpen ? 'is-active' : ''}`}
          onClick={() => setIsMobileToolsOpen((v) => !v)}
          aria-expanded={isMobileToolsOpen}
        >
          <SlidersHorizontal size={14} />
          <span>{readOnly ? 'View Info' : mode === 'draw' ? 'Draw Tools' : 'Format Tools'}</span>
          {isMobileToolsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {!readOnly && (
          <div className="pp-mobile-quick-mode">
            <button
              type="button"
              className={`pp-mode-btn ${mode === 'text' ? 'is-active' : ''}`}
              onClick={() => onModeChange('text')}
            >
              <Type size={14} />
              <span>Write</span>
            </button>
            <button
              type="button"
              className={`pp-mode-btn ${mode === 'draw' ? 'is-active' : ''}`}
              onClick={() => {
                onModeChange('draw');
                setIsMobileToolsOpen(true);
              }}
            >
              <PenTool size={14} />
              <span>Draw</span>
            </button>
            <button
              type="button"
              className={`pp-mobile-style-icon ${isPageStyleOpen ? 'is-active' : ''}`}
              onClick={onTogglePageStyle}
              title="Page Style"
              aria-label="Page Style"
            >
              <Palette size={15} />
            </button>
          </div>
        )}
        </div>
      )}

      {/* Mode Switcher */}
      <div className="pp-mode-switch" role="tablist" aria-label="Workspace mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'text'}
          className={`pp-mode-btn ${mode === 'text' ? 'is-active' : ''}`}
          onClick={() => onModeChange('text')}
        >
          <Type size={15} />
          <span>Write</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'draw'}
          className={`pp-mode-btn ${mode === 'draw' ? 'is-active' : ''}`}
          onClick={() => onModeChange('draw')}
        >
          <PenTool size={15} />
          <span>Draw</span>
        </button>
      </div>

      <div className="pp-sidebar-scroll">
        {readOnly ? (
          <div className="pp-toc-sidebar-hint">
            <p>
              <strong>Public Read-Only Mode</strong>
            </p>
            <p>
              You are viewing the shared PinkPages study notebook. Browse pages, flip sheets, jump via the Table of Contents, or search any topic.
            </p>
            {onOpenUnlockModal && (
              <button
                type="button"
                className="pp-primary-btn"
                style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
                onClick={onOpenUnlockModal}
              >
                <span>Unlock Owner Editing</span>
              </button>
            )}
          </div>
        ) : mode === 'text' ? (
          isTocPage ? (
            <div className="pp-toc-sidebar-hint">
              <p>
                <strong>Index Page Active</strong>
              </p>
              <p>
                Use the Table of Contents editor on the page to add, edit, nest, or jump to study topics.
              </p>
              <p>Switch to any study note page to use the full rich-text editor, or use Draw mode to annotate.</p>
            </div>
          ) : (
            <>
              {/* Typography */}
              <div className="pp-tool-section">
                <div className="pp-section-title">Typography</div>
                <select
                  className="pp-select pp-select-full"
                  aria-label="Font family"
                  value={currentFont}
                  disabled={!editor}
                  onChange={(e) => {
                    const val = e.target.value;
                    applyTypographyMark({ fontFamily: val });
                  }}
                >
                  <option value="">Default Font</option>
                  {FONT_FAMILIES.map((f) => (
                    <option key={f.label} value={f.value} style={{ fontFamily: f.value }}>
                      {f.label}
                    </option>
                  ))}
                </select>

                <div className="pp-split-row">
                  <select
                    className="pp-select"
                    aria-label="Font size"
                    value={currentSize}
                    disabled={!editor}
                    onChange={(e) => {
                      const val = e.target.value;
                      applyTypographyMark({ fontSize: val });
                    }}
                  >
                    <option value="">Size</option>
                    {FONT_SIZES.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                  </select>

                  <select
                    className="pp-select"
                    aria-label="Paragraph style"
                    value={currentBlockType}
                    disabled={!editor}
                    onChange={(e) => handleBlockChange(e.target.value)}
                  >
                    <option value="p">Paragraph</option>
                    <option value="h1">Heading 1</option>
                    <option value="h2">Heading 2</option>
                    <option value="h3">Heading 3</option>
                  </select>
                </div>
              </div>

              {/* Formatting */}
              <div className="pp-tool-section">
                <div className="pp-section-title">Format</div>
                <div className="pp-btn-grid">
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('bold') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleBold().run()}
                    title="Bold (Ctrl+B)"
                  >
                    <Bold size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('italic') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleItalic().run()}
                    title="Italic (Ctrl+I)"
                  >
                    <Italic size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('underline') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleUnderline().run()}
                    title="Underline (Ctrl+U)"
                  >
                    <Underline size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('strike') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleStrike().run()}
                    title="Strikethrough"
                  >
                    <Strikethrough size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('superscript') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleSuperscript().run()}
                    title="Superscript"
                  >
                    <Superscript size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('subscript') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleSubscript().run()}
                    title="Subscript"
                  >
                    <Subscript size={15} />
                  </button>
                </div>

                {/* Colors */}
                <div className="pp-color-bar">
                  <button
                    type="button"
                    className={`pp-color-trigger ${openColorPanel === 'text' ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() =>
                      setOpenColorPanel(openColorPanel === 'text' ? null : 'text')
                    }
                    title="Text Color"
                  >
                    <Palette size={14} />
                    <span>Text</span>
                    <span
                      className="pp-color-dot"
                      style={{ backgroundColor: currentColor }}
                    />
                  </button>

                  <button
                    type="button"
                    className={`pp-color-trigger ${openColorPanel === 'highlight' ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() =>
                      setOpenColorPanel(
                        openColorPanel === 'highlight' ? null : 'highlight'
                      )
                    }
                    title="Highlight Color"
                  >
                    <Highlighter size={14} />
                    <span>Highlight</span>
                  </button>
                </div>

                {openColorPanel === 'text' && (
                  <div className="pp-inline-palette">
                    {TEXT_COLOR_PRESETS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`pp-swatch-mini ${currentColor === c ? 'is-active' : ''}`}
                        style={{ backgroundColor: c }}
                        onMouseDown={keepSelection}
                        onClick={() => editor?.chain().focus().setColor(c).run()}
                        title={c}
                      />
                    ))}
                    <input
                      type="color"
                      className="pp-color-picker-mini"
                      value={currentColor}
                      onChange={(e) =>
                        editor?.chain().focus().setColor(e.target.value).run()
                      }
                      title="Custom text color"
                    />
                  </div>
                )}

                {openColorPanel === 'highlight' && (
                  <div className="pp-inline-palette">
                    {HIGHLIGHT_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        className={`pp-swatch-mini ${!c.value ? 'is-none' : ''}`}
                        style={{ backgroundColor: c.value || '#FFFCFD' }}
                        onMouseDown={keepSelection}
                        onClick={() => {
                          if (!c.value) {
                            editor?.chain().focus().unsetHighlight().run();
                          } else {
                            editor
                              ?.chain()
                              .focus()
                              .setHighlight({ color: c.value })
                              .run();
                          }
                        }}
                        title={c.label}
                      />
                    ))}
                    <input
                      type="color"
                      className="pp-color-picker-mini"
                      defaultValue="#FCE0EC"
                      onChange={(e) =>
                        editor
                          ?.chain()
                          .focus()
                          .setHighlight({ color: e.target.value })
                          .run()
                      }
                      title="Custom highlight color"
                    />
                  </div>
                )}
              </div>

              {/* Paragraph, Alignment & Lists */}
              <div className="pp-tool-section">
                <div className="pp-section-title">Layout &amp; Lists</div>
                <div className="pp-btn-grid is-four">
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive({ textAlign: 'left' }) ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().setTextAlign('left').run()}
                    title="Align Left"
                  >
                    <AlignLeft size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive({ textAlign: 'center' }) ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().setTextAlign('center').run()}
                    title="Align Center"
                  >
                    <AlignCenter size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive({ textAlign: 'right' }) ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().setTextAlign('right').run()}
                    title="Align Right"
                  >
                    <AlignRight size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive({ textAlign: 'justify' }) ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
                    title="Justify"
                  >
                    <AlignJustify size={15} />
                  </button>
                </div>

                <div className="pp-btn-grid is-four">
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('bulletList') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleBulletList().run()}
                    title="Bulleted List"
                  >
                    <List size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('orderedList') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleOrderedList().run()}
                    title="Numbered List"
                  >
                    <ListOrdered size={15} />
                  </button>
                  <button
                    type="button"
                    className="pp-tool-btn"
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().outdent().run()}
                    title="Decrease Indent (Shift+Tab)"
                  >
                    <IndentDecrease size={15} />
                  </button>
                  <button
                    type="button"
                    className="pp-tool-btn"
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().indent().run()}
                    title="Increase Indent (Tab)"
                  >
                    <IndentIncrease size={15} />
                  </button>
                </div>

                <select
                  className="pp-select pp-select-full"
                  aria-label="Line spacing"
                  value={currentLineHeight}
                  disabled={!editor}
                  onChange={(e) => {
                    if (!editor) return;
                    const val = e.target.value;
                    if (!val) {
                      editor.chain().focus().unsetLineHeight().run();
                    } else {
                      editor.chain().focus().setLineHeight(val).run();
                    }
                  }}
                >
                  <option value="">Line Spacing (Auto)</option>
                  {LINE_SPACINGS.map((ls) => (
                    <option key={ls.value} value={ls.value}>
                      {ls.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Code & Study Blocks */}
              <div className="pp-tool-section">
                <div className="pp-section-title">Code &amp; Inserts</div>
                <div className="pp-code-insert-row">
                  <select
                    className="pp-select"
                    aria-label="Code block language"
                    value={selectedCodeLang}
                    onChange={(e) => setSelectedCodeLang(e.target.value)}
                  >
                    {CODE_LANGUAGES.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={`pp-code-insert-btn ${editor?.isActive('codeBlock') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={handleInsertCodeBlock}
                    title="Insert / Toggle Code Block"
                  >
                    <Code2 size={14} />
                    <span>Code</span>
                  </button>
                </div>

                <div className="pp-btn-grid is-four">
                  <button
                    type="button"
                    className="pp-tool-btn"
                    onMouseDown={keepSelection}
                    onClick={() =>
                      editor
                        ?.chain()
                        .focus()
                        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                        .run()
                    }
                    title="Insert 3×3 Table"
                  >
                    <TableIcon size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('blockquote') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().toggleBlockquote().run()}
                    title="Blockquote"
                  >
                    <Quote size={15} />
                  </button>
                  <button
                    type="button"
                    className={`pp-tool-btn ${editor?.isActive('link') ? 'is-active' : ''}`}
                    onMouseDown={keepSelection}
                    onClick={() => {
                      const prev = editor?.getAttributes('link')?.href || 'https://';
                      setLinkUrl(prev);
                      setLinkPopoverOpen((v) => !v);
                    }}
                    title="Insert / Edit Link"
                  >
                    <Link2 size={15} />
                  </button>
                  <button
                    type="button"
                    className="pp-tool-btn"
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().setHorizontalRule().run()}
                    title="Divider Line"
                  >
                    <Minus size={15} />
                  </button>
                </div>

                {linkPopoverOpen && (
                  <form className="pp-link-form" onSubmit={handleApplyLink}>
                    <input
                      type="url"
                      className="pp-link-input"
                      placeholder="https://example.com"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                    />
                    <div className="pp-link-actions">
                      <button type="submit" className="pp-mini-pill">
                        Apply
                      </button>
                      <button
                        type="button"
                        className="pp-mini-pill is-ghost"
                        onClick={() => {
                          editor?.chain().focus().unsetLink().run();
                          setLinkPopoverOpen(false);
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Undo / Redo */}
              <div className="pp-tool-section">
                <div className="pp-btn-grid is-two">
                  <button
                    type="button"
                    className="pp-tool-btn"
                    disabled={!editor?.can().undo()}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().undo().run()}
                    title="Undo (Ctrl+Z)"
                  >
                    <Undo2 size={15} />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    className="pp-tool-btn"
                    disabled={!editor?.can().redo()}
                    onMouseDown={keepSelection}
                    onClick={() => editor?.chain().focus().redo().run()}
                    title="Redo (Ctrl+Y)"
                  >
                    <Redo2 size={15} />
                    <span>Redo</span>
                  </button>
                </div>
              </div>
            </>
          )
        ) : (
          /* DRAW & SHAPES TOOLBAR */
          <>
            <div className="pp-tool-section">
              <div className="pp-section-title">Brushes &amp; Select</div>
              <div className="pp-btn-grid">
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'select' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('select')}
                  title="Select, Move & Resize"
                >
                  <MousePointer2 size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'pencil' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('pencil')}
                  title="Freehand Pencil"
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'pen' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('pen')}
                  title="Smooth Pen"
                >
                  <PenTool size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'highlighter' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('highlighter')}
                  title="Highlighter Brush"
                >
                  <Highlighter size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'eraser' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('eraser')}
                  title="Eraser (drag over strokes/shapes)"
                >
                  <Eraser size={15} />
                </button>
              </div>
            </div>

            <div className="pp-tool-section">
              <div className="pp-section-title">Shapes</div>
              <div className="pp-btn-grid">
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'rect' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('rect')}
                  title="Rectangle"
                >
                  <Square size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'circle' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('circle')}
                  title="Circle"
                >
                  <Circle size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'triangle' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('triangle')}
                  title="Triangle"
                >
                  <Triangle size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'line' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('line')}
                  title="Straight Line"
                >
                  <Minus size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'arrow' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('arrow')}
                  title="Arrow"
                >
                  <ArrowUpRight size={15} />
                </button>
                <button
                  type="button"
                  className={`pp-tool-btn ${drawTool === 'freehand-shape' ? 'is-active' : ''}`}
                  onClick={() => onDrawToolChange('freehand-shape')}
                  title="Freehand Closed Shape"
                >
                  <Spline size={15} />
                </button>
              </div>
            </div>

            <div className="pp-tool-section">
              <div className="pp-slider-group">
                <div className="pp-slider-head">
                  <span>Brush / Stroke</span>
                  <span>{drawBrushSize}px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={24}
                  value={drawBrushSize}
                  onChange={(e) => onDrawBrushSizeChange(Number(e.target.value))}
                  className="pp-slider"
                />
              </div>

              <div className="pp-slider-group">
                <div className="pp-slider-head">
                  <span>Opacity</span>
                  <span>{Math.round(drawOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={drawOpacity}
                  onChange={(e) => onDrawOpacityChange(Number(e.target.value))}
                  className="pp-slider"
                />
              </div>
            </div>

            <div className="pp-tool-section">
              <div className="pp-section-title">Stroke Color</div>
              <div className="pp-inline-palette">
                {DRAW_COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`pp-swatch-mini ${drawStrokeColor === c ? 'is-active' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => onDrawStrokeColorChange(c)}
                    title={c}
                  />
                ))}
                <input
                  type="color"
                  className="pp-color-picker-mini"
                  value={drawStrokeColor}
                  onChange={(e) => onDrawStrokeColorChange(e.target.value)}
                  title="Custom stroke color"
                />
              </div>

              <div className="pp-section-title" style={{ marginTop: 10 }}>
                Shape Fill
              </div>
              <div className="pp-inline-palette">
                <button
                  type="button"
                  className={`pp-swatch-mini is-none ${!drawFillColor ? 'is-active' : ''}`}
                  onClick={() => onDrawFillColorChange('')}
                  title="Transparent fill"
                />
                {DRAW_COLOR_PRESETS.slice(0, 8).map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`pp-swatch-mini ${drawFillColor === c ? 'is-active' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => onDrawFillColorChange(c)}
                    title={c}
                  />
                ))}
                <input
                  type="color"
                  className="pp-color-picker-mini"
                  value={drawFillColor || '#F8C8DC'}
                  onChange={(e) => onDrawFillColorChange(e.target.value)}
                  title="Custom fill color"
                />
              </div>
            </div>

            <div className="pp-tool-section">
              <div className="pp-btn-grid is-two">
                <button
                  type="button"
                  className="pp-tool-btn"
                  disabled={!drawHistoryState.canUndo}
                  onClick={onDrawUndo}
                  title="Undo Drawing"
                >
                  <Undo2 size={15} />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  className="pp-tool-btn"
                  disabled={!drawHistoryState.canRedo}
                  onClick={onDrawRedo}
                  title="Redo Drawing"
                >
                  <Redo2 size={15} />
                  <span>Redo</span>
                </button>
              </div>
              <div className="pp-btn-grid is-two" style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="pp-tool-btn is-danger-soft"
                  disabled={!drawHistoryState.hasSelection}
                  onClick={onDrawDeleteSelected}
                  title="Delete selected shape"
                >
                  <Trash2 size={14} />
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  className="pp-tool-btn is-danger-soft"
                  onClick={onDrawClearAll}
                  title="Clear all drawings on this page"
                >
                  <Eraser size={14} />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Page Style Button */}
      {!readOnly && (
        <div className="pp-sidebar-footer">
          <button
            type="button"
            className={`pp-page-style-btn ${isPageStyleOpen ? 'is-active' : ''}`}
            onClick={onTogglePageStyle}
          >
            <SlidersHorizontal size={15} />
            <span>Page Style</span>
          </button>
        </div>
      )}
    </aside>
  );
}
