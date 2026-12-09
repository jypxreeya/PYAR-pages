import React from 'react';
import { X, Sparkles } from 'lucide-react';
import {
  LINE_COLOR_PRESETS,
  PAGE_MARGINS,
  PAPER_COLOR_PRESETS,
  PAPER_LINE_SPACINGS,
  PAPER_STYLES,
} from '../constants/notebookDefaults';

export default function PageStylePopover({
  styleConfig,
  onUpdateStyle,
  onApplyToAll,
  onClose,
}) {
  const current = styleConfig || {};

  return (
    <div className="pp-popover-card pp-page-style-popover" role="dialog" aria-label="Page style settings">
      <div className="pp-popover-header">
        <span>Customize This Page</span>
        <button type="button" className="pp-popover-close" onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>

      <div className="pp-popover-section">
        <label className="pp-field-label">Paper Pattern</label>
        <div className="pp-segmented-grid">
          {PAPER_STYLES.map((ps) => (
            <button
              key={ps.id}
              type="button"
              className={`pp-seg-btn ${current.paperStyle === ps.id ? 'is-active' : ''}`}
              onClick={() => onUpdateStyle({ paperStyle: ps.id })}
            >
              {ps.label}
            </button>
          ))}
        </div>
      </div>

      <div className="pp-popover-section">
        <label className="pp-field-label">Paper Color</label>
        <div className="pp-swatch-row">
          {PAPER_COLOR_PRESETS.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`pp-swatch ${current.paperColor === c.value ? 'is-active' : ''}`}
              style={{ backgroundColor: c.value }}
              title={c.label}
              onClick={() => onUpdateStyle({ paperColor: c.value })}
            />
          ))}
          <input
            type="color"
            className="pp-color-picker-mini"
            value={current.paperColor || '#FFFCFD'}
            onChange={(e) => onUpdateStyle({ paperColor: e.target.value })}
            title="Custom paper color"
          />
        </div>
      </div>

      <div className="pp-popover-section">
        <label className="pp-field-label">Line / Grid Color</label>
        <div className="pp-swatch-row">
          {LINE_COLOR_PRESETS.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`pp-swatch ${current.lineColor === c.value ? 'is-active' : ''}`}
              style={{ backgroundColor: c.value }}
              title={c.label}
              onClick={() => onUpdateStyle({ lineColor: c.value })}
            />
          ))}
          <input
            type="color"
            className="pp-color-picker-mini"
            value={current.lineColor || '#F4D4E2'}
            onChange={(e) => onUpdateStyle({ lineColor: e.target.value })}
            title="Custom line color"
          />
        </div>
      </div>

      <div className="pp-popover-section">
        <label className="pp-field-label">Line / Grid Spacing</label>
        <select
          className="pp-select"
          value={Number(current.lineSpacing) || 28}
          onChange={(e) => onUpdateStyle({ lineSpacing: Number(e.target.value) })}
        >
          {PAPER_LINE_SPACINGS.map((ls) => (
            <option key={ls.value} value={ls.value}>
              {ls.label}
            </option>
          ))}
        </select>
      </div>

      <div className="pp-popover-section">
        <label className="pp-field-label">Page Margins</label>
        <div className="pp-segmented-grid is-three">
          {PAGE_MARGINS.map((m) => (
            <button
              key={m.value}
              type="button"
              className={`pp-seg-btn ${current.marginSize === m.value ? 'is-active' : ''}`}
              onClick={() => onUpdateStyle({ marginSize: m.value })}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="pp-popover-footer">
        <button type="button" className="pp-secondary-btn" onClick={onApplyToAll}>
          <Sparkles size={14} />
          <span>Apply to All Note Pages</span>
        </button>
      </div>
    </div>
  );
}
