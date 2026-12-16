# PinkPages — Cloud Persistence & Deployment Guide (Supabase + Vercel)

PinkPages uses **Supabase PostgreSQL** as its single shared cloud database, **Supabase Realtime** for cross-device updates, a **Supabase Edge Function** (`notebook-sync`) for server-side owner PIN verification and authorized writes, and **IndexedDB** as an offline safety cache and local migration source.

---

## 1. Create a Supabase Project

1. Go to [https://supabase.com](https://supabase.com) and create a new project.
2. Once ready, open **Project Settings → API** and note:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon / public key** (`VITE_SUPABASE_ANON_KEY`)
   > Never expose `service_role` or your owner PIN in frontend code or `.env` files prefixed with `VITE_`.

---

## 2. Create Database Tables, RLS & Realtime

1. Open **SQL Editor** in your Supabase Dashboard.
2. Copy and run the entire contents of [`supabase/schema.sql`](supabase/schema.sql).
3. This creates:
   - `public.notebooks`, `public.pages`, and `public.toc` with optimistic concurrency `version` columns.
   - **Row Level Security (RLS)** allowing public `SELECT` (read-only) for all visitors and **blocking all public writes** (`INSERT`, `UPDATE`, `DELETE`).
   - **Supabase Realtime** publication for live cross-device synchronization.

---

## 3. Deploy the `notebook-sync` Edge Function & Set Owner PIN

> **Important:** Supabase automatically injects `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` into every Edge Function. **Do not** create custom secrets starting with `SUPABASE_` — only set `OWNER_PIN`.

`supabase/config.toml` already configures `verify_jwt = false` for `notebook-sync` (required when using `sb_publishable_...` keys and CORS preflight). Deploy using the Supabase CLI:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase secrets set OWNER_PIN=your-secret-pin
npx supabase functions deploy notebook-sync --no-verify-jwt
```

> `--no-verify-jwt` lets the Edge Function receive public `verify_pin` requests while still validating `OWNER_PIN` and HMAC-signed `x-owner-token` headers server-side on every write.

---

## 4. Configure Local Environment Variables

Create a `.env` file in the project root (based on `.env.example`):

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Run locally:

```bash
npm install
npm run dev
```

---

## 5. Deploy to Vercel

1. Push the repository to GitHub/GitLab/Bitbucket (ensure `.env` is gitignored).
2. Import the project in [Vercel](https://vercel.com).
3. Under **Project Settings → Environment Variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy! (`vercel.json` is already configured for SPA routing.)

---

## 6. Migrating Your Existing Local Notes

1. Open the deployed PinkPages URL in the browser that contains your existing IndexedDB notes.
2. Click **Unlock Edit** in the top bar and enter your `OWNER_PIN`.
3. PinkPages detects your existing IndexedDB records and uploads them to Supabase with page-count and ID verification—without deleting your local IndexedDB data.
4. If you have a downloaded `.json` backup (e.g. `pinkpages-backup-2026-12-09.json`), you can also open **Settings → Restore Backup to Cloud** while in Owner Mode to upload and verify it in Supabase.
