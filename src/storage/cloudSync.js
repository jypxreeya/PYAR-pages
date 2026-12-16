import { DEFAULT_NOTEBOOK_SETTINGS, DEFAULT_PAGE_STYLE } from '../constants/notebookDefaults';
import {
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  getSupabaseClient,
  isSupabaseConfigured,
} from './supabaseClient';

const NOTEBOOK_ID = 'default';
const OWNER_TOKEN_STORAGE_KEY = 'pinkpages_owner_token';

export function getStoredOwnerToken() {
  try {
    return localStorage.getItem(OWNER_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredOwnerToken(token) {
  try {
    if (token) {
      localStorage.setItem(OWNER_TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(OWNER_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in private mode
  }
}

export function mapRowToNotebook(row) {
  return {
    id: row.id || NOTEBOOK_ID,
    title: row.title || 'PinkPages Study Notebook',
    pageOrder: Array.isArray(row.page_order) ? row.page_order : [],
    settings: {
      ...DEFAULT_NOTEBOOK_SETTINGS,
      ...(row.settings || {}),
    },
    schemaVersion: row.schema_version || 1,
    version: row.version || 1,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : Date.now(),
  };
}

export function mapRowToPage(row) {
  return {
    id: row.id,
    type: row.type === 'toc' ? 'toc' : 'note',
    contentHtml: row.content_html ?? '<p></p>',
    contentJson: row.content_json ?? null,
    plainText: row.plain_text ?? '',
    headings: Array.isArray(row.headings) ? row.headings : [],
    drawingJson: row.drawing_json ?? null,
    style: {
      ...DEFAULT_PAGE_STYLE,
      ...(row.style || {}),
    },
    version: row.version || 1,
    updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : Date.now(),
  };
}

export function mapRowToToc(row) {
  return {
    id: row?.id || NOTEBOOK_ID,
    items: Array.isArray(row?.items) ? row.items : [],
    version: row?.version || 1,
    updatedAt: row?.updated_at ? new Date(row.updated_at).getTime() : Date.now(),
  };
}

async function callSyncEdgeFunction(payload, ownerToken = '') {
  if (!isSupabaseConfigured()) {
    const err = new Error('Supabase environment variables are not configured.');
    err.code = 'UNCONFIGURED';
    throw err;
  }

  const endpoint = `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/notebook-sync`;
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        ...(ownerToken ? { 'x-owner-token': ownerToken } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch (networkErr) {
    const err = new Error(
      `Could not reach the notebook-sync Edge Function (${networkErr?.message || 'Failed to fetch'}). Confirm 'notebook-sync' is deployed in Supabase with JWT verification disabled (verify_jwt = false).`
    );
    err.code = 'NETWORK';
    throw err;
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (res.status === 404) {
    const err = new Error(
      "Edge Function 'notebook-sync' was not found (404). Please deploy supabase/functions/notebook-sync to your Supabase project."
    );
    err.code = 'NOT_FOUND';
    throw err;
  }

  if (!res.ok || !data?.ok) {
    const err = new Error(data?.error || `Cloud sync failed (HTTP ${res.status})`);
    if (res.status === 401) err.code = 'UNAUTHORIZED';
    else if (res.status === 409) err.code = data?.code || 'CONFLICT';
    else err.code = 'SERVER';
    err.details = data;
    throw err;
  }

  return data;
}

/**
 * Retrieves the shared cloud notebook from Supabase.
 * Never creates or overwrites an empty notebook if cloud data is missing or unreachable.
 */
export async function fetchSharedNotebookFromCloud() {
  if (!isSupabaseConfigured()) {
    return { status: 'unconfigured' };
  }

  const supabase = getSupabaseClient();
  const [nbRes, pagesRes, tocRes] = await Promise.all([
    supabase.from('notebooks').select('*').eq('id', NOTEBOOK_ID).maybeSingle(),
    supabase.from('pages').select('*').eq('notebook_id', NOTEBOOK_ID),
    supabase.from('toc').select('*').eq('id', NOTEBOOK_ID).maybeSingle(),
  ]);

  if (nbRes.error) {
    throw new Error(nbRes.error.message || 'Failed to load notebook from Supabase.');
  }
  if (pagesRes.error) {
    throw new Error(pagesRes.error.message || 'Failed to load pages from Supabase.');
  }
  if (tocRes.error) {
    throw new Error(tocRes.error.message || 'Failed to load Table of Contents from Supabase.');
  }

  if (!nbRes.data || !pagesRes.data || pagesRes.data.length === 0) {
    return { status: 'empty' };
  }

  const notebook = mapRowToNotebook(nbRes.data);
  const pageMap = new Map(pagesRes.data.map((r) => [r.id, mapRowToPage(r)]));

  // Preserve page_order, and append any orphan pages rather than dropping them
  const orderedPages = [];
  const seen = new Set();
  for (const id of notebook.pageOrder) {
    const p = pageMap.get(id);
    if (p) {
      orderedPages.push(p);
      seen.add(id);
    }
  }
  for (const [id, p] of pageMap.entries()) {
    if (!seen.has(id)) {
      orderedPages.push(p);
      notebook.pageOrder.push(id);
    }
  }

  if (orderedPages.length === 0) {
    return { status: 'empty' };
  }

  const toc = mapRowToToc(tocRes.data);
  const versions = {
    notebook: notebook.version,
    toc: toc.version,
    pages: Object.fromEntries(orderedPages.map((p) => [p.id, p.version || 1])),
  };

  return {
    status: 'found',
    notebook,
    pages: orderedPages,
    toc,
    versions,
  };
}

export async function verifyOwnerPin(pin) {
  const res = await callSyncEdgeFunction({ action: 'verify_pin', pin });
  setStoredOwnerToken(res.ownerToken);
  return res.ownerToken;
}

export async function checkOwnerTokenValid(token) {
  if (!token) return false;
  try {
    await callSyncEdgeFunction({ action: 'check_token' }, token);
    return true;
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') {
      setStoredOwnerToken('');
      return false;
    }
    // Network error shouldn't immediately log out an offline owner
    return true;
  }
}

export async function saveChangesToCloud({
  ownerToken,
  notebook,
  updatedPages = [],
  deletedPageIds = [],
  toc,
  expectedVersions,
  forceOverwrite = false,
}) {
  return callSyncEdgeFunction(
    {
      action: 'save_changes',
      notebook,
      updatedPages,
      deletedPageIds,
      toc,
      expectedVersions,
      forceOverwrite,
    },
    ownerToken
  );
}

export async function migrateBundleToCloud({
  ownerToken,
  notebook,
  pages,
  toc,
  forceOverwrite = false,
}) {
  return callSyncEdgeFunction(
    {
      action: 'migrate_bundle',
      notebook,
      pages,
      toc,
      forceOverwrite,
    },
    ownerToken
  );
}

export function subscribeToNotebookRealtime({
  onNotebookRow,
  onPageUpsert,
  onPageDelete,
  onTocRow,
}) {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel('pinkpages-shared-notebook')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notebooks',
        filter: `id=eq.${NOTEBOOK_ID}`,
      },
      (payload) => {
        if (payload.new && onNotebookRow) {
          onNotebookRow(mapRowToNotebook(payload.new));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'pages',
        filter: `notebook_id=eq.${NOTEBOOK_ID}`,
      },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          if (payload.old?.id && onPageDelete) {
            onPageDelete(payload.old.id);
          }
        } else if (payload.new && onPageUpsert) {
          onPageUpsert(mapRowToPage(payload.new));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'toc',
        filter: `id=eq.${NOTEBOOK_ID}`,
      },
      (payload) => {
        if (payload.new && onTocRow) {
          onTocRow(mapRowToToc(payload.new));
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
