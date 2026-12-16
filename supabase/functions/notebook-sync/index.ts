import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-owner-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const NOTEBOOK_ID = 'default';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

async function getSigningKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function createOwnerToken(secret: string): Promise<string> {
  const payload = JSON.stringify({
    role: 'owner',
    exp: Date.now() + TOKEN_TTL_MS,
  });
  const payloadB64 = toBase64Url(new TextEncoder().encode(payload));
  const key = await getSigningKey(secret);
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64))
  );
  return `${payloadB64}.${toBase64Url(sig)}`;
}

async function verifyOwnerToken(token: string | null, secret: string): Promise<boolean> {
  if (!token || !token.includes('.')) return false;
  const [payloadB64, sigB64] = token.split('.');
  if (!payloadB64 || !sigB64) return false;
  try {
    const key = await getSigningKey(secret);
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(payloadB64)
    );
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64)));
    return payload?.role === 'owner' && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  // Provided automatically by Supabase Edge Runtime (do not set as custom SUPABASE_* secrets)
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  // Only OWNER_PIN needs to be configured as a custom Edge Function secret
  const ownerPin = Deno.env.get('OWNER_PIN') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ ok: false, error: 'Supabase server environment is not configured.' }, 500);
  }
  if (!ownerPin) {
    return jsonResponse({ ok: false, error: 'OWNER_PIN secret is not configured on the server.' }, 500);
  }

  const signingSecret = `${ownerPin}:${serviceRoleKey}`;
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body' }, 400);
  }

  const action = String(body.action || '');

  // 1. Verify Owner PIN
  if (action === 'verify_pin') {
    const pin = String(body.pin ?? '');
    if (!pin || !timingSafeEqual(pin, ownerPin)) {
      return jsonResponse({ ok: false, error: 'Incorrect owner PIN.' }, 401);
    }
    const ownerToken = await createOwnerToken(signingSecret);
    return jsonResponse({ ok: true, ownerToken });
  }

  // All remaining actions require a valid signed owner token
  const token = req.headers.get('x-owner-token');
  const authorized = await verifyOwnerToken(token, signingSecret);
  if (!authorized) {
    return jsonResponse(
      { ok: false, error: 'Owner authorization required. Please unlock Owner Mode with your PIN.' },
      401
    );
  }

  // 2. Validate existing token without mutating
  if (action === 'check_token') {
    return jsonResponse({ ok: true });
  }

  // 3. Safe migration / initial bootstrap with verification
  if (action === 'migrate_bundle') {
    const notebook = body.notebook as Record<string, unknown> | undefined;
    const pages = (body.pages as Array<Record<string, unknown>>) || [];
    const toc = body.toc as Record<string, unknown> | undefined;
    const forceOverwrite = Boolean(body.forceOverwrite);

    if (!notebook || !Array.isArray(pages) || pages.length === 0) {
      return jsonResponse({ ok: false, error: 'Invalid notebook bundle for migration.' }, 400);
    }

    const { data: existingNb, error: checkErr } = await admin
      .from('notebooks')
      .select('id, version')
      .eq('id', NOTEBOOK_ID)
      .maybeSingle();

    if (checkErr) {
      return jsonResponse({ ok: false, error: checkErr.message }, 500);
    }

    if (existingNb && !forceOverwrite) {
      return jsonResponse(
        {
          ok: false,
          code: 'ALREADY_EXISTS',
          error: 'Cloud notebook already exists. Avoided overwriting existing cloud data.',
        },
        409
      );
    }

    const nowIso = new Date().toISOString();
    const nextNbVersion = (existingNb?.version || 0) + 1;

    const { error: nbUpsertErr } = await admin.from('notebooks').upsert({
      id: NOTEBOOK_ID,
      title: String(notebook.title || 'PinkPages Study Notebook'),
      page_order: notebook.pageOrder || pages.map((p) => p.id),
      settings: notebook.settings || {},
      schema_version: Number(notebook.schemaVersion || 1),
      version: nextNbVersion,
      updated_at: nowIso,
    });

    if (nbUpsertErr) {
      return jsonResponse({ ok: false, error: nbUpsertErr.message }, 500);
    }

    if (forceOverwrite) {
      // Remove stale pages not in incoming bundle
      const incomingIds = pages.map((p) => String(p.id));
      const { data: existingPages } = await admin
        .from('pages')
        .select('id')
        .eq('notebook_id', NOTEBOOK_ID);
      const toDelete = (existingPages || [])
        .map((p) => p.id)
        .filter((id) => !incomingIds.includes(id));
      if (toDelete.length > 0) {
        await admin.from('pages').delete().in('id', toDelete);
      }
    }

    const pageRows = pages.map((p) => ({
      id: String(p.id),
      notebook_id: NOTEBOOK_ID,
      type: p.type === 'toc' ? 'toc' : 'note',
      content_html: String(p.contentHtml ?? '<p></p>'),
      content_json: p.contentJson ?? null,
      plain_text: String(p.plainText ?? ''),
      headings: Array.isArray(p.headings) ? p.headings : [],
      drawing_json: p.drawingJson ?? null,
      style: p.style || {},
      version: 1,
      updated_at: nowIso,
    }));

    const { error: pagesErr } = await admin.from('pages').upsert(pageRows);
    if (pagesErr) {
      return jsonResponse({ ok: false, error: pagesErr.message }, 500);
    }

    const { error: tocErr } = await admin.from('toc').upsert({
      id: NOTEBOOK_ID,
      notebook_id: NOTEBOOK_ID,
      items: Array.isArray(toc?.items) ? toc.items : [],
      version: 1,
      updated_at: nowIso,
    });
    if (tocErr) {
      return jsonResponse({ ok: false, error: tocErr.message }, 500);
    }

    // Verify uploaded notebook, TOC, and every page ID exist in Supabase
    const [{ data: verifiedNb, error: vNbErr }, { data: verifiedPages, error: verifyErr }, { data: verifiedToc, error: vTocErr }] =
      await Promise.all([
        admin.from('notebooks').select('id, page_order').eq('id', NOTEBOOK_ID).maybeSingle(),
        admin.from('pages').select('id').eq('notebook_id', NOTEBOOK_ID),
        admin.from('toc').select('id').eq('id', NOTEBOOK_ID).maybeSingle(),
      ]);

    if (vNbErr || verifyErr || vTocErr) {
      return jsonResponse(
        { ok: false, error: vNbErr?.message || verifyErr?.message || vTocErr?.message },
        500
      );
    }

    const uploadedIds = new Set((verifiedPages || []).map((p) => p.id));
    const allMatched = pages.every((p) => uploadedIds.has(String(p.id)));
    if (!verifiedNb || !verifiedToc || !allMatched || uploadedIds.size !== pages.length) {
      return jsonResponse(
        {
          ok: false,
          error: `Migration verification mismatch (expected ${pages.length} pages, found ${uploadedIds.size}).`,
        },
        500
      );
    }

    return jsonResponse({
      ok: true,
      verified: true,
      pageCount: uploadedIds.size,
      versions: {
        notebook: nextNbVersion,
        toc: 1,
        pages: Object.fromEntries(pages.map((p) => [String(p.id), 1])),
      },
    });
  }

  // 4. Incremental Save with Optimistic Concurrency Conflict Detection
  if (action === 'save_changes') {
    const notebook = body.notebook as Record<string, unknown> | null;
    const updatedPages = (body.updatedPages as Array<Record<string, unknown>>) || [];
    const deletedPageIds = (body.deletedPageIds as string[]) || [];
    const toc = body.toc as Record<string, unknown> | null;
    const expectedVersions = (body.expectedVersions as {
      notebook?: number;
      toc?: number;
      pages?: Record<string, number>;
    }) || {};
    const forceOverwrite = Boolean(body.forceOverwrite);

    const nowIso = new Date().toISOString();
    const nextVersions: {
      notebook?: number;
      toc?: number;
      pages: Record<string, number>;
    } = { pages: {} };

    // Conflict checks unless forceOverwrite is true
    if (!forceOverwrite) {
      if (notebook && typeof expectedVersions.notebook === 'number') {
        const { data: curNb } = await admin
          .from('notebooks')
          .select('version')
          .eq('id', NOTEBOOK_ID)
          .maybeSingle();
        if (curNb && curNb.version > expectedVersions.notebook) {
          return jsonResponse(
            {
              ok: false,
              code: 'CONFLICT',
              error: 'Another device saved newer notebook changes. Reload latest or overwrite.',
            },
            409
          );
        }
      }

      if (toc && typeof expectedVersions.toc === 'number') {
        const { data: curToc } = await admin
          .from('toc')
          .select('version')
          .eq('id', NOTEBOOK_ID)
          .maybeSingle();
        if (curToc && curToc.version > expectedVersions.toc) {
          return jsonResponse(
            {
              ok: false,
              code: 'CONFLICT',
              error: 'Another device saved newer Table of Contents changes.',
            },
            409
          );
        }
      }

      if (updatedPages.length > 0 && expectedVersions.pages) {
        const ids = updatedPages.map((p) => String(p.id));
        const { data: curPages } = await admin
          .from('pages')
          .select('id, version')
          .in('id', ids);
        for (const row of curPages || []) {
          const exp = expectedVersions.pages[row.id];
          if (typeof exp === 'number' && row.version > exp) {
            return jsonResponse(
              {
                ok: false,
                code: 'CONFLICT',
                conflictPageId: row.id,
                error: 'Another device saved newer edits to this page.',
              },
              409
            );
          }
        }
      }
    }

    // Apply notebook update
    if (notebook) {
      const { data: curNb } = await admin
        .from('notebooks')
        .select('version')
        .eq('id', NOTEBOOK_ID)
        .maybeSingle();
      const nextVer = (curNb?.version || 0) + 1;
      const { error: nbErr } = await admin.from('notebooks').upsert({
        id: NOTEBOOK_ID,
        title: String(notebook.title || 'PinkPages Study Notebook'),
        page_order: notebook.pageOrder || [],
        settings: notebook.settings || {},
        schema_version: Number(notebook.schemaVersion || 1),
        version: nextVer,
        updated_at: nowIso,
      });
      if (nbErr) return jsonResponse({ ok: false, error: nbErr.message }, 500);
      nextVersions.notebook = nextVer;
    }

    // Apply page updates
    if (updatedPages.length > 0) {
      const ids = updatedPages.map((p) => String(p.id));
      const { data: curPages } = await admin
        .from('pages')
        .select('id, version')
        .in('id', ids);
      const curVerMap = new Map((curPages || []).map((r) => [r.id, r.version]));

      const rows = updatedPages.map((p) => {
        const id = String(p.id);
        const nextVer = (curVerMap.get(id) || 0) + 1;
        nextVersions.pages[id] = nextVer;
        return {
          id,
          notebook_id: NOTEBOOK_ID,
          type: p.type === 'toc' ? 'toc' : 'note',
          content_html: String(p.contentHtml ?? '<p></p>'),
          content_json: p.contentJson ?? null,
          plain_text: String(p.plainText ?? ''),
          headings: Array.isArray(p.headings) ? p.headings : [],
          drawing_json: p.drawingJson ?? null,
          style: p.style || {},
          version: nextVer,
          updated_at: nowIso,
        };
      });

      const { error: upErr } = await admin.from('pages').upsert(rows);
      if (upErr) return jsonResponse({ ok: false, error: upErr.message }, 500);
    }

    // Apply page deletions
    if (deletedPageIds.length > 0) {
      const { error: delErr } = await admin
        .from('pages')
        .delete()
        .in('id', deletedPageIds);
      if (delErr) return jsonResponse({ ok: false, error: delErr.message }, 500);
    }

    // Apply TOC update
    if (toc) {
      const { data: curToc } = await admin
        .from('toc')
        .select('version')
        .eq('id', NOTEBOOK_ID)
        .maybeSingle();
      const nextVer = (curToc?.version || 0) + 1;
      const { error: tocErr } = await admin.from('toc').upsert({
        id: NOTEBOOK_ID,
        notebook_id: NOTEBOOK_ID,
        items: Array.isArray(toc.items) ? toc.items : [],
        version: nextVer,
        updated_at: nowIso,
      });
      if (tocErr) return jsonResponse({ ok: false, error: tocErr.message }, 500);
      nextVersions.toc = nextVer;
    }

    return jsonResponse({
      ok: true,
      versions: nextVersions,
      savedAt: nowIso,
    });
  }

  return jsonResponse({ ok: false, error: `Unknown action: ${action}` }, 400);
});
