import { DEFAULT_PAGE_STYLE, PAGE_MARGINS } from '../constants/notebookDefaults';

export function getMarginConfig(marginSize) {
  return PAGE_MARGINS.find((m) => m.value === marginSize) || PAGE_MARGINS[1];
}

export function buildPaperBackgroundStyles(styleConfig) {
  const style = { ...DEFAULT_PAGE_STYLE, ...(styleConfig || {}) };
  const spacing = Number(style.lineSpacing) || 28;
  const line = style.lineColor || '#F4D4E2';
  const paper = style.paperColor || '#FFFCFD';

  const base = {
    backgroundColor: paper,
  };

  if (style.paperStyle === 'plain') {
    return base;
  }

  if (style.paperStyle === 'ruled') {
    return {
      ...base,
      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${spacing - 1}px, ${line} ${spacing - 1}px, ${line} ${spacing}px)`,
      backgroundPosition: '0 22px',
    };
  }

  if (style.paperStyle === 'dotted') {
    const dotSize = spacing;
    return {
      ...base,
      backgroundImage: `radial-gradient(circle, ${line} 1.35px, transparent 1.35px)`,
      backgroundSize: `${dotSize}px ${dotSize}px`,
      backgroundPosition: '14px 14px',
    };
  }

  if (style.paperStyle === 'grid') {
    const gridSize = spacing;
    return {
      ...base,
      backgroundImage: `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`,
      backgroundSize: `${gridSize}px ${gridSize}px`,
      backgroundPosition: '0 0',
    };
  }

  return base;
}
