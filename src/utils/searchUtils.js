/**
 * Extracts plain text and headings from an HTML string without mounting a TipTap instance.
 */
export function extractIndexMetadataFromHtml(html) {
  if (!html || typeof html !== 'string') {
    return { plainText: '', headings: [] };
  }
  const container = document.createElement('div');
  container.innerHTML = html;

  const headings = [];
  const headingEls = container.querySelectorAll('h1, h2, h3, h4');
  for (const el of headingEls) {
    const text = (el.textContent || '').trim();
    if (text) {
      headings.push({
        level: Number(el.tagName.slice(1)) || 1,
        text,
      });
    }
  }

  const plainText = (container.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();

  return { plainText, headings };
}

function buildSnippet(text, queryLower, maxLen = 110) {
  if (!text) return '';
  const lower = text.toLowerCase();
  const idx = lower.indexOf(queryLower);
  if (idx === -1) {
    return text.length > maxLen ? `${text.slice(0, maxLen)}…` : text;
  }
  const start = Math.max(0, idx - 32);
  const end = Math.min(text.length, idx + queryLower.length + 68);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end)}${suffix}`;
}

/**
 * Searches across page numbers, Table of Contents entries, headings, and full text of all pages.
 */
export function searchNotebook({ query, pages, tocItems }) {
  const trimmed = (query || '').trim();
  if (!trimmed) return [];

  const qLower = trimmed.toLowerCase();
  const results = [];
  const seenKeys = new Set();

  // 1. Direct page number match: e.g. "45" or "page 45"
  const pageNumMatch = trimmed.match(/^(?:page\s*|p\.?\s*)?(\d+)$/i);
  if (pageNumMatch) {
    const num = parseInt(pageNumMatch[1], 10);
    if (num >= 1 && num <= pages.length) {
      const targetPage = pages[num - 1];
      const heading = targetPage?.headings?.[0]?.text || (targetPage?.type === 'toc' ? 'Table of Contents' : `Page ${num}`);
      results.push({
        key: `page-num-${num}`,
        kind: 'page',
        pageNumber: num,
        pageId: targetPage.id,
        heading,
        snippet: targetPage.plainText
          ? targetPage.plainText.slice(0, 100) + (targetPage.plainText.length > 100 ? '…' : '')
          : 'Open this page directly',
        matchTerm: '',
      });
      seenKeys.add(`page-${num}`);
    } else if (num > pages.length) {
      results.push({
        key: `page-missing-${num}`,
        kind: 'info',
        pageNumber: pages.length,
        pageId: pages[pages.length - 1]?.id,
        heading: `Page ${num} does not exist yet`,
        snippet: `This notebook currently has ${pages.length} page${pages.length === 1 ? '' : 's'}. Click to jump to the last page.`,
        matchTerm: '',
      });
    }
  }

  // 2. Table of Contents topic & subtopic matches
  const scanToc = (items, parentTitle = null) => {
    for (const item of items || []) {
      const titleLower = (item.title || '').toLowerCase();
      if (titleLower.includes(qLower)) {
        const targetPageNum = Math.max(1, Math.min(pages.length, Number(item.startPage) || 1));
        const targetPage = pages[targetPageNum - 1];
        if (targetPage) {
          results.push({
            key: `toc-${item.id}`,
            kind: 'toc',
            pageNumber: targetPageNum,
            pageId: targetPage.id,
            heading: parentTitle ? `${parentTitle} › ${item.title}` : item.title,
            snippet: `Table of Contents entry · Pages ${item.startPage}${item.endPage > item.startPage ? `–${item.endPage}` : ''}`,
            matchTerm: trimmed,
          });
        }
      }
      if (Array.isArray(item.children)) {
        scanToc(item.children, item.title);
      }
    }
  };
  scanToc(tocItems);

  // 3. Heading & full-text search across ALL pages
  pages.forEach((page, index) => {
    const pageNumber = index + 1;
    if (page.type === 'toc') return;

    const matchingHeading = (page.headings || []).find((h) =>
      (h.text || '').toLowerCase().includes(qLower)
    );
    const plain = page.plainText || '';
    const textMatches = plain.toLowerCase().includes(qLower);

    if (matchingHeading || textMatches) {
      const headingLabel =
        matchingHeading?.text ||
        page.headings?.[0]?.text ||
        `Notes on Page ${pageNumber}`;

      results.push({
        key: `content-${page.id}`,
        kind: matchingHeading ? 'heading' : 'content',
        pageNumber,
        pageId: page.id,
        heading: headingLabel,
        snippet: buildSnippet(plain, qLower) || 'Matching heading found',
        matchTerm: trimmed,
      });
    }
  });

  return results.slice(0, 40);
}
