import React, { useEffect, useRef } from 'react';
import { useEditor, EditorContent, ReactNodeViewRenderer } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle } from '@tiptap/extension-text-style';
import FontFamily from '@tiptap/extension-font-family';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Placeholder from '@tiptap/extension-placeholder';
import { createLowlight, common } from 'lowlight';

import { FontSize } from './extensions/FontSize';
import { LineHeight } from './extensions/LineHeight';
import { Indent } from './extensions/Indent';
import CodeBlockComponent from './extensions/CodeBlockComponent';
import { sanitizePastedHtml } from '../utils/pasteSanitizer';

const lowlight = createLowlight(common);

const CustomCodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockComponent);
  },
}).configure({
  lowlight,
  defaultLanguage: 'python',
});

export default function RichTextLayer({
  pageId,
  initialHtml,
  defaultFontFamily,
  defaultFontSize,
  isDrawMode,
  readOnly = false,
  searchMatchTerm,
  onEditorReady,
  onContentChange,
}) {
  const latestPageIdRef = useRef(pageId);
  latestPageIdRef.current = pageId;

  const isSettingContentRef = useRef(false);

  const editor = useEditor({
    editable: !readOnly,
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            target: '_blank',
            rel: 'noopener noreferrer',
            class: 'pp-link',
          },
        },
        underline: {},
      }),
      TextStyle,
      FontFamily,
      FontSize,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Subscript,
      Superscript,
      LineHeight,
      Indent,
      Table.configure({
        resizable: false,
      }),
      TableRow,
      TableHeader,
      TableCell,
      CustomCodeBlock,
      Placeholder.configure({
        placeholder:
          'Start writing your study notes, paste formatted content from docs or LeetCode, or insert a code block…',
      }),
    ],
    content: initialHtml || '<p></p>',
    editorProps: {
      attributes: {
        class: 'pp-tiptap-prose',
        spellcheck: 'true',
      },
      transformPastedHTML(html) {
        return sanitizePastedHtml(html);
      },
      handlePaste(view, event) {
        // Inside a codeBlock, paste plain text with indentation & newlines preserved
        const { state } = view;
        const parentType = state.selection.$from.parent.type.name;
        if (parentType === 'codeBlock') {
          const text = event.clipboardData?.getData('text/plain');
          if (typeof text === 'string' && text.length > 0) {
            event.preventDefault();
            const normalized = text.replace(/\r\n/g, '\n');
            view.dispatch(state.tr.insertText(normalized));
            return true;
          }
        }
        return false;
      },
    },
    onCreate({ editor: ed }) {
      ed.storage.pinkPagesTypingStyle = { fontFamily: null, fontSize: null };
    },
    onUpdate({ editor: ed }) {
      if (isSettingContentRef.current) return;
      onContentChange(latestPageIdRef.current, ed.getHTML());
    },
    onSelectionUpdate({ editor: ed }) {
      const pending = ed.storage.pinkPagesTypingStyle;
      if (!pending || (!pending.fontFamily && !pending.fontSize)) return;
      const { selection } = ed.state;
      // Preserve pending typing font/size on empty blocks so clicking an empty page keeps chosen font
      if (selection.empty && selection.$from.parent.content.size === 0) {
        const textStyleType = ed.schema.marks.textStyle;
        if (textStyleType) {
          const existing = ed.getAttributes('textStyle') || {};
          const needsFont = pending.fontFamily && existing.fontFamily !== pending.fontFamily;
          const needsSize = pending.fontSize && existing.fontSize !== pending.fontSize;
          if (needsFont || needsSize) {
            const merged = {
              ...existing,
              ...(pending.fontFamily ? { fontFamily: pending.fontFamily } : {}),
              ...(pending.fontSize ? { fontSize: pending.fontSize } : {}),
            };
            const tr = ed.state.tr.addStoredMark(textStyleType.create(merged));
            ed.view.dispatch(tr);
          }
        }
      }
    },
  });

  useEffect(() => {
    if (onEditorReady) {
      onEditorReady(editor);
    }
    return () => {
      if (onEditorReady) onEditorReady(null);
    };
  }, [editor, onEditorReady]);

  // Keep TipTap editable state synced with Owner/Read-Only mode
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!readOnly);
  }, [editor, readOnly]);

  // Sync content when switching pages or receiving remote cloud updates
  useEffect(() => {
    if (!editor) return;
    const targetHtml = initialHtml || '<p></p>';
    if (editor.getHTML() !== targetHtml && (!editor.isFocused || readOnly)) {
      isSettingContentRef.current = true;
      editor.commands.setContent(targetHtml, { emitUpdate: false });
      isSettingContentRef.current = false;
    }
  }, [pageId, initialHtml, editor, readOnly]);

  // Scroll to matching text when navigated from Search
  useEffect(() => {
    if (!editor || !searchMatchTerm) return;
    const term = searchMatchTerm.trim().toLowerCase();
    if (!term) return;

    const timer = setTimeout(() => {
      const rootEl = editor.view?.dom;
      if (!rootEl) return;
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.textContent || '';
        const idx = text.toLowerCase().indexOf(term);
        if (idx !== -1 && node.parentElement) {
          node.parentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
          try {
            const range = document.createRange();
            range.setStart(node, idx);
            range.setEnd(node, idx + term.length);
            const sel = window.getSelection();
            if (sel) {
              sel.removeAllRanges();
              sel.addRange(range);
            }
          } catch {
            // Ignore selection errors if DOM changed
          }
          break;
        }
      }
    }, 140);

    return () => clearTimeout(timer);
  }, [editor, pageId, searchMatchTerm]);

  return (
    <div
      className={`pp-editor-layer ${isDrawMode ? 'is-draw-mode' : ''}`}
      style={{
        fontFamily: defaultFontFamily || '"Poppins", sans-serif',
        fontSize: defaultFontSize || '15px',
      }}
      onClick={() => {
        if (!readOnly && !isDrawMode && editor && !editor.isFocused) {
          editor.commands.focus();
        }
      }}
    >
      <EditorContent editor={editor} />
    </div>
  );
}
