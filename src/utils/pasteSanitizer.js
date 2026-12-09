import DOMPurify from 'dompurify';
import { FONT_FAMILIES } from '../constants/notebookDefaults';

const ALLOWED_TAGS = [
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'strike',
  'sup',
  'sub',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'hr',
  'a',
  'span',
  'div',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'mark',
];

const ALLOWED_ATTR = [
  'href',
  'target',
  'rel',
  'style',
  'class',
  'colspan',
  'rowspan',
  'data-color',
  'data-indent',
  'data-line-height',
];

const SAFE_FONT_MAP = new Map([
  ['arial', 'Arial, Helvetica, sans-serif'],
  ['helvetica', 'Arial, Helvetica, sans-serif'],
  ['georgia', 'Georgia, serif'],
  ['times new roman', '"Times New Roman", Times, serif'],
  ['times', '"Times New Roman", Times, serif'],
  ['poppins', '"Poppins", sans-serif'],
  ['lato', '"Lato", sans-serif'],
  ['nunito', '"Nunito", sans-serif'],
  ['inter', '"Inter", sans-serif'],
  ['roboto', '"Roboto", sans-serif'],
  ['open sans', '"Open Sans", sans-serif'],
  ['merriweather', '"Merriweather", serif'],
  ['playfair display', '"Playfair Display", serif'],
  ['montserrat', '"Montserrat", sans-serif'],
]);

function normalizeFontFamily(rawFont) {
  if (!rawFont) return null;
  const parts = rawFont
    .split(',')
    .map((p) => p.replace(/['"]/g, '').trim().toLowerCase())
    .filter(Boolean);

  for (const part of parts) {
    if (SAFE_FONT_MAP.has(part)) {
      return SAFE_FONT_MAP.get(part);
    }
  }

  // Fallback gracefully without breaking layout
  if (parts.some((p) => p.includes('serif') && !p.includes('sans'))) {
    return 'Georgia, serif';
  }
  if (parts.some((p) => p.includes('mono') || p.includes('courier') || p.includes('consolas'))) {
    return '"JetBrains Mono", monospace';
  }
  return FONT_FAMILIES[0].value;
}

function parseColorLuminance(colorStr) {
  if (!colorStr) return null;
  const trimmed = colorStr.trim().toLowerCase();
  if (trimmed === 'white' || trimmed === '#fff' || trimmed === '#ffffff') return 255;

  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((c) => c + c)
        .join('');
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  return null;
}

function normalizeFontSize(rawSize) {
  if (!rawSize) return null;
  const match = rawSize.trim().match(/^([\d.]+)(px|pt|em|rem)?$/i);
  if (!match) return null;
  let num = parseFloat(match[1]);
  const unit = (match[2] || 'px').toLowerCase();
  if (unit === 'pt') num = Math.round(num * 1.333);
  if (unit === 'em' || unit === 'rem') num = Math.round(num * 15);
  if (!Number.isFinite(num)) return null;
  const clamped = Math.max(10, Math.min(40, Math.round(num)));
  return `${clamped}px`;
}

function normalizeIndent(rawValue) {
  if (!rawValue) return null;
  const match = rawValue.trim().match(/^([\d.]+)(px|pt|em|rem)?$/i);
  if (!match) return null;
  let px = parseFloat(match[1]);
  const unit = (match[2] || 'px').toLowerCase();
  if (unit === 'pt') px *= 1.333;
  if (unit === 'em' || unit === 'rem') px *= 16;
  const level = Math.round(px / 28);
  if (level <= 0) return null;
  return Math.min(6, level);
}

function isDarkBackgroundColor(colorStr) {
  const lum = parseColorLuminance(colorStr);
  return lum !== null && lum < 75;
}

function cleanElementTree(root) {
  // Handle Google Docs wrapper <b style="font-weight: normal">
  const bTags = Array.from(root.querySelectorAll('b'));
  for (const b of bTags) {
    const fw = (b.style?.fontWeight || '').toLowerCase();
    if (fw === 'normal' || fw === '400') {
      const fragment = document.createDocumentFragment();
      while (b.firstChild) {
        fragment.appendChild(b.firstChild);
      }
      b.replaceWith(fragment);
    }
  }

  // Convert code blocks cleanly and preserve whitespace
  const preTags = Array.from(root.querySelectorAll('pre'));
  for (const pre of preTags) {
    // Strip inline dark background colors or span styles inside <pre> so our code block theme applies cleanly
    const rawText = pre.textContent || '';
    const existingCode = pre.querySelector('code');
    const langClass = existingCode?.className || pre.className || '';
    const langMatch = langClass.match(/language-([a-z0-9_+-]+)/i);

    const newPre = document.createElement('pre');
    const newCode = document.createElement('code');
    if (langMatch) {
      newCode.className = `language-${langMatch[1].toLowerCase()}`;
    }
    newCode.textContent = rawText.replace(/\r\n/g, '\n');
    newPre.appendChild(newCode);
    pre.replaceWith(newPre);
  }

  // Normalize spans and block styles
  const allElements = Array.from(root.querySelectorAll('*'));
  for (const el of allElements) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'pre' || tag === 'code') {
      if (el.closest('pre')) continue;
    }

    // Remove unsafe or layout-breaking attributes
    el.removeAttribute('id');
    el.removeAttribute('width');
    el.removeAttribute('height');

    // Sanitize links
    if (tag === 'a') {
      const href = (el.getAttribute('href') || '').trim();
      if (!/^(https?:|mailto:|#)/i.test(href)) {
        el.removeAttribute('href');
      } else {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    }

    const style = el.style;
    if (!style) continue;

    const keptStyles = [];

    // Text alignment on block elements
    const textAlign = style.textAlign;
    if (['left', 'center', 'right', 'justify'].includes(textAlign)) {
      keptStyles.push(`text-align: ${textAlign}`);
    }

    // Font family
    if (style.fontFamily) {
      const normFont = normalizeFontFamily(style.fontFamily);
      if (normFont) keptStyles.push(`font-family: ${normFont}`);
    }

    // Font size
    if (style.fontSize && !['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
      const normSize = normalizeFontSize(style.fontSize);
      if (normSize) keptStyles.push(`font-size: ${normSize}`);
    }

    // Line height
    if (style.lineHeight) {
      const lh = parseFloat(style.lineHeight);
      if (Number.isFinite(lh) && lh >= 1.0 && lh <= 3.0) {
        keptStyles.push(`line-height: ${lh}`);
      }
    }

    // Indentation on block elements
    if (['p', 'div', 'h1', 'h2', 'h3', 'h4'].includes(tag)) {
      const indentLevel = normalizeIndent(style.marginLeft || style.paddingLeft || style.textIndent);
      if (indentLevel) {
        el.setAttribute('data-indent', String(indentLevel));
      }
    }

    // Text color (avoid invisible white-on-white paste from dark mode sites)
    const rawColor = style.color;
    const rawBg = style.backgroundColor;
    if (rawColor) {
      const lum = parseColorLuminance(rawColor);
      if (lum !== null && lum > 225 && (!rawBg || isDarkBackgroundColor(rawBg) || rawBg === 'transparent')) {
        // Skip near-white text pasted from dark theme
      } else if (lum !== null) {
        keptStyles.push(`color: ${rawColor}`);
      }
    }

    // Highlight background color (ignore plain white/transparent/dark page backgrounds)
    if (rawBg && rawBg !== 'transparent' && rawBg !== 'inherit') {
      const bgLum = parseColorLuminance(rawBg);
      if (bgLum !== null && bgLum < 248 && !isDarkBackgroundColor(rawBg)) {
        keptStyles.push(`background-color: ${rawBg}`);
        if (tag === 'mark') {
          el.setAttribute('data-color', rawBg);
        }
      }
    }

    // Inline formatting via CSS in spans (common in Google Docs / Notion / web pages)
    const fw = (style.fontWeight || '').toLowerCase();
    const isBold = fw === 'bold' || Number(fw) >= 600;
    const isItalic = (style.fontStyle || '').toLowerCase() === 'italic';
    const textDec = (style.textDecoration || style.textDecorationLine || '').toLowerCase();
    const isUnderline = textDec.includes('underline');
    const isStrike = textDec.includes('line-through');

    if (keptStyles.length > 0) {
      el.setAttribute('style', keptStyles.join('; '));
    } else {
      el.removeAttribute('style');
    }

    // Wrap semantic inline formatting if coming from styled span
    if (tag === 'span' && (isBold || isItalic || isUnderline || isStrike)) {
      let inner = el;
      const wrapWith = (wrapperTag) => {
        const w = document.createElement(wrapperTag);
        while (inner.firstChild) w.appendChild(inner.firstChild);
        inner.appendChild(w);
        inner = w;
      };
      if (isBold) wrapWith('strong');
      if (isItalic) wrapWith('em');
      if (isUnderline) wrapWith('u');
      if (isStrike) wrapWith('s');
    }
  }

  // Convert bare <div> blocks (that aren't inside tables) to <p> so TipTap preserves paragraphs cleanly
  const divs = Array.from(root.querySelectorAll('div'));
  for (const div of divs) {
    if (div.closest('pre')) continue;
    // Detect VS Code / LeetCode pasted code divs (monospace font-family with multiple lines or spans)
    const p = document.createElement('p');
    for (const attr of div.attributes) {
      if (['style', 'data-indent', 'data-line-height'].includes(attr.name)) {
        p.setAttribute(attr.name, attr.value);
      }
    }
    while (div.firstChild) {
      p.appendChild(div.firstChild);
    }
    div.replaceWith(p);
  }
}

export function sanitizePastedHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  const purified = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'svg'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
    KEEP_CONTENT: true,
  });

  const container = document.createElement('div');
  container.innerHTML = purified;
  cleanElementTree(container);
  return container.innerHTML;
}

export function looksLikeCodeBlock(text) {
  if (!text || typeof text !== 'string') return false;
  const lines = text.split('\n');
  if (lines.length < 2) return false;
  const indentedLines = lines.filter((l) => /^(\s{2,}|\t)/.test(l)).length;
  const codeSignals = [
    /\b(def|class|import|from|return|public|private|static|void|int|const|let|var|function|SELECT|FROM|WHERE)\b/,
    /[{};]\s*$/m,
    /=>/,
    /#include\s*</,
  ];
  const signalHits = codeSignals.filter((re) => re.test(text)).length;
  return indentedLines >= 1 && signalHits >= 1;
}
