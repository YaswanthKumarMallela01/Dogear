# Dogear

Dogear turns your PDF books into a realistic page-turning book and helps you build a daily reading habit.

**Live App:** https://dogear-32p.pages.dev/

## Features

- **Private Library & Cloud Sync:** Email/password auth via Supabase, private `{user_id}/{book_id}.pdf` storage bucket, Row Level Security on all 8 Postgres tables, 50 MB/file & 1 GB account quota checks, Page 1 cover thumbnails, TUS upload progress bar, editable title/author, and full delete confirmation (removing storage file, DB records, and local cache).
- **Offline Bandwidth Saving:** Downloads each PDF once into IndexedDB on first open and clears the local cache automatically on sign-out.
- **Realistic Book Reader:** Two-page spread on desktop / single page on narrow screens via `@openpageflip/core`, CC0/Public-Domain paper turn sound (`public/sounds/page-turn.ogg`) with mute & volume slider, keyboard (`ArrowLeft`/`ArrowRight`) and corner/button navigation, jump-to-page, resume at last page, fullscreen (`F` / `Esc`) with auto-hiding toolbar, and Day / Sepia / Night themes.
- **Sharp Zoom & Magnifier:** Zoom `100%`–`300%` (buttons, `+`/`-`/`0`, `Ctrl+scroll`) re-rendering PDF pages and text layers sharply with pan support, plus a cursor-following high-resolution magnifying lens (`M`).
- **Highlights, Notes & Export:** Select text anywhere (including near page edges without triggering accidental flips), copy cleanly, highlight in 4 colors with normalized `(0..1)` coordinates accurate across every zoom level, attach/edit/delete notes, jump from sidebar, and export all notes/highlights as Markdown.
- **Scanned Books (OCR) & Search:** Detects pages without usable text layers, runs non-blocking English OCR via `tesseract.js` Web Worker on the current + next 2 pages only, caches normalized word boxes in `page_text`, and searches across native + OCR pages while reporting unprocessed scanned pages.
- **Read Aloud:** Browser Web Speech API with play/pause/stop, speed & voice selection, sentence-level splitting, live sentence highlighting, automatic page turns, and starting from selected text.
- **Daily Reading Habits:** Daily goals (minutes or pages), current & longest streaks using your local calendar date, active-time tracking (counts only while tab is visible and recently active or reading aloud), 30-day activity bar chart, and chapter/book time-left estimates.

---

## Local Setup

### Prerequisites
- **Node.js** `>= 20.19.0` (tested on Node `v20.20.1`)
- **npm** `>= 10`
- A free **Supabase** project

### 1. Install dependencies
```bash
npm install
```

### 2. Configure `.env`
Copy `.env.example` to `.env` in the repository root (`Dogear/.env`):
```bash
cp .env.example .env
```
Open `.env` and fill in the two public keys from **Supabase Dashboard → Project Settings → API**:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```
> Never put `service_role` keys, AI API keys, or PDF books in `.env` or Git.

### 3. Apply Supabase SQL migrations
Run the files in `supabase/migrations/` in order inside **Supabase Dashboard → SQL Editor**:
1. `supabase/migrations/202612130001_initial_schema.sql` — Tables, RLS policies, table grants, 50 MB / 1 GB quota enforcement
2. `supabase/migrations/202612130002_storage_books_bucket.sql` — Private `books` bucket and `storage.objects` policies
3. `supabase/migrations/202612130003_increment_reading_session.sql` — Atomic `increment_reading_session` RPC for reading habit deltas
4. `supabase/migrations/202612130004_table_grants.sql` — Explicit `authenticated` table & RPC grants (also included in `0001`/`0003` for fresh setups)

### 4. Start locally & verify
```bash
npm run dev        # Start local dev server
npm run typecheck  # TypeScript check
npm run lint       # ESLint check
npm run test       # Run Vitest unit & component tests
npm run build      # Build production bundle into dist/
```

---

## Free Deployment Guide

### Option 1: Cloudflare Pages (Recommended)
1. Push your code to GitHub (`YaswanthKumarMallela01/Dogear`).
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select the `Dogear` repository.
3. Configure build settings:
   - **Framework preset:** `React (Vite)`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Add environment variables under **Settings → Environment variables** (Production & Preview):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Deploy, then add your `*.pages.dev` URL under **Supabase → Authentication → URL Configuration → Site URL** and **Redirect URLs**.

### Option 2: Vercel / Netlify
- **Vercel:** Connect GitHub repo (`vercel.json` SPA rewrites already included), build command `npm run build`, output `dist`, add both `VITE_SUPABASE_*` env vars.
- **Netlify:** Connect GitHub repo, build command `npm run build`, publish directory `dist`, add both `VITE_SUPABASE_*` env vars.

---

## Keyboard Shortcuts in Reader

- `ArrowLeft` / `ArrowRight` — Previous / Next page spread
- `+` / `=` and `-` / `0` (or `Ctrl + Scroll`) — Zoom in / out / reset to 100%
- `Ctrl + Z` / `Ctrl + Y` (or `Ctrl + Shift + Z`) — Undo / Redo highlights, notes, and bookmarks
- `M` — Toggle high-resolution magnifying lens
- `F` / `Esc` — Toggle / exit fullscreen mode
- `Ctrl + F` — Open in-book search

---

## Sound Attribution

- [`public/sounds/page-turn.ogg`](public/sounds/page-turn.ogg) — *Turning a page* by *planish* (via PDSounds), Public Domain / CC0 equivalent: https://commons.wikimedia.org/wiki/File:Turning_a_page.ogg
