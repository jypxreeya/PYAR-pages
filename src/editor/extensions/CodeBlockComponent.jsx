import React, { useState } from 'react';
import { NodeViewWrapper, NodeViewContent } from '@tiptap/react';
import { Check, Copy, Code2 } from 'lucide-react';
import { CODE_LANGUAGES } from '../../constants/notebookDefaults';

export default function CodeBlockComponent({ node, updateAttributes }) {
  const [copied, setCopied] = useState(false);
  const currentLang = node.attrs.language || 'python';

  const handleCopy = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(node.textContent || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <NodeViewWrapper className="pp-code-block">
      <div className="pp-code-header" contentEditable={false}>
        <div className="pp-code-lang-wrap">
          <Code2 size={14} className="pp-code-icon" />
          <select
            className="pp-code-lang-select"
            value={currentLang}
            onChange={(e) => updateAttributes({ language: e.target.value })}
            aria-label="Code language"
          >
            {CODE_LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="pp-code-copy-btn"
          onClick={handleCopy}
          title="Copy code"
        >
          {copied ? (
            <>
              <Check size={13} />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={13} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="pp-code-pre">
        <NodeViewContent as="code" />
      </pre>
    </NodeViewWrapper>
  );
}
