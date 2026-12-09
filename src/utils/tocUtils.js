export function createTocItemId() {
  return `toc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Remaps TOC page references when pages are reordered, inserted, or deleted.
 * @param {Array} items - TOC items array
 * @param {Array<string>} oldOrder - Page IDs before change
 * @param {Array<string>} newOrder - Page IDs after change
 */
export function remapTocForPageOrderChange(items, oldOrder, newOrder) {
  if (!Array.isArray(items) || items.length === 0) return items || [];
  if (!Array.isArray(oldOrder) || !Array.isArray(newOrder) || newOrder.length === 0) {
    return items;
  }

  // Map old 1-based page number -> new 1-based page number
  const newIndexById = new Map();
  newOrder.forEach((id, idx) => {
    newIndexById.set(id, idx + 1);
  });

  const remapPageNum = (oldNum, fallbackClamp) => {
    const n = Number(oldNum);
    if (!Number.isFinite(n) || n < 1) return 1;
    const oldId = oldOrder[n - 1];
    if (oldId && newIndexById.has(oldId)) {
      return newIndexById.get(oldId);
    }
    // If that exact page was deleted, clamp sensibly
    if (fallbackClamp !== undefined) return fallbackClamp;
    return Math.min(n, newOrder.length);
  };

  const remapEntry = (entry) => {
    const startOld = Number(entry.startPage) || 1;
    const endOld = Number(entry.endPage) || startOld;

    // Collect surviving page numbers in the old [startOld..endOld] range
    const survivingNewNums = [];
    for (let p = startOld; p <= endOld; p++) {
      const id = oldOrder[p - 1];
      if (id && newIndexById.has(id)) {
        survivingNewNums.push(newIndexById.get(id));
      }
    }

    let nextStart;
    let nextEnd;
    if (survivingNewNums.length > 0) {
      // If range stayed mostly contiguous, take min..max, otherwise map start and end
      if (startOld === endOld) {
        nextStart = survivingNewNums[0];
        nextEnd = survivingNewNums[0];
      } else {
        nextStart = remapPageNum(startOld, Math.min(...survivingNewNums));
        nextEnd = remapPageNum(endOld, Math.max(...survivingNewNums));
        if (nextEnd < nextStart) {
          nextStart = Math.min(...survivingNewNums);
          nextEnd = Math.max(...survivingNewNums);
        }
      }
    } else {
      nextStart = Math.min(startOld, newOrder.length);
      nextEnd = Math.max(nextStart, Math.min(endOld, newOrder.length));
    }

    const updated = {
      ...entry,
      startPage: Math.max(1, Math.min(newOrder.length, nextStart)),
      endPage: Math.max(1, Math.min(newOrder.length, nextEnd)),
    };

    if (Array.isArray(entry.children)) {
      updated.children = entry.children.map(remapEntry);
    }

    return updated;
  };

  return items.map(remapEntry);
}

export function formatPageRange(startPage, endPage) {
  const s = Number(startPage) || 1;
  const e = Number(endPage) || s;
  if (e <= s) return `Page ${s}`;
  return `Pages ${s}–${e}`;
}
