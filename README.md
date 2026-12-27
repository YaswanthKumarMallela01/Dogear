# Dogear

Dogear turns your PDF books into a realistic page-turning book and helps you build a daily reading habit.

**Live App:** https://dogear-32p.pages.dev/

## Features

- **Private Library & Amygdala Auth Bridge:** Authentication powered by Amygdala Auth-as-a-Service (email/password, Google & GitHub OAuth, 2FA/TOTP MFA, password reset, Cloudflare Turnstile, and server-side RS256 JWKS verification + `HttpOnly` refresh cookies via Cloudflare Pages Functions), bridged 1:1 to Supabase Row Level Security so existing books stay isolated and protected under `{user_id}/{book_id}.pdf`. Includes 50 MB/file & 1 GB account quota checks, Page 1 cover thumbnails, TUS upload progress bar, editable title/author, and full delete confirmation (removing storage file, DB records, and local cache).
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
Open `.env` and fill in your Supabase keys from **Supabase Dashboard → Project Settings → API Keys** (`sb_secret_...` under **Secret keys**, or legacy `service_role` under **Legacy anon, service_role API keys**), plus your Amygdala Auth key:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key

# Server-only secrets (used by Vite dev middleware locally and Cloudflare Pages Functions in production)
# Accepts either Supabase's new Secret key (sb_secret_...) or legacy service_role JWT
SUPABASE_SECRET_KEY=your-supabase-secret-key
AMYGDALA_BASE_URL=https://amygdala-api-37nt.onrender.com
AMYGDALA_API_KEY=YOUR_API_KEY_HERE
```
> Never prefix `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `AMYGDALA_API_KEY` with `VITE_`, and never commit `.env`, secret/service keys, AI API keys, or PDF books to Git.

### 3. Apply Supabase SQL migrations
Run the files in `supabase/migrations/` in order inside **Supabase Dashboard → SQL Editor**:
1. `supabase/migrations/202612130001_initial_schema.sql` — Tables, RLS policies, table grants, 50 MB / 1 GB quota enforcement
2. `supabase/migrations/202612130002_storage_books_bucket.sql` — Private `books` bucket and `storage.objects` policies
3. `supabase/migrations/202612130003_increment_reading_session.sql` — Atomic `increment_reading_session` RPC for reading habit deltas
4. `supabase/migrations/202612130004_table_grants.sql` — Explicit `authenticated` table & RPC grants (also included in `0001`/`0003` for fresh setups)
5. `supabase/migrations/202612200001_amygdala_user_links.sql` — Server-only `amygdala_user_links` identity bridge preserving existing user libraries cleanly
6. `supabase/migrations/202612200002_word_definitions.sql` — Optional cloud-synced `word_definitions` table for underlined dictionary meanings (also cached locally in the browser)
7. `supabase/migrations/202612270001_service_role_digest_grants.sql` — Read-only `SELECT` grants on `word_definitions` and `books` for `service_role` (needed for the optional daily email digest script)
8. `supabase/migrations/202612270002_collections_and_goals.sql` — Optional collections tags on `books`, yearly book goal on `user_settings`, and SM-2 flashcard review state in `word_review_progress` (all gracefully fall back to `localStorage` if not yet applied)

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
   - `SUPABASE_SECRET_KEY` (paste your `sb_secret_...` key from Supabase API Keys and mark as Secret / Encrypted; `SUPABASE_SERVICE_ROLE_KEY` also works)
   - `AMYGDALA_BASE_URL` (`https://amygdala-api-37nt.onrender.com`)
   - `AMYGDALA_API_KEY` (mark as Secret / Encrypted)
5. Deploy (`functions/api/auth/[[path]].ts` automatically deploys as Cloudflare Pages Functions), then add `https://dogear-32p.pages.dev` (and `http://localhost:5173` for local dev) to your **Amygdala API key Allowed Origins** and **Supabase → Authentication → URL Configuration → Site URL**. (Turnstile verification runs via Amygdala's hosted `amygdala-turnstile.js` popup/redirect helper, so no domain needs to be added to Cloudflare Turnstile Hostname Management.)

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

## Optional: Daily 6:00 AM Meanings Email (Google Apps Script)

A standalone, secret-free template for emailing 4 saved words every morning (`Good morning` greeting + `Word — simple English meaning — paragraph using the word`) using Gemini's fast Flash fallback chain (`gemini-3.5-flash-lite` primary) and Gmail's native `MailApp` lives in [`scripts/google-apps-script/`](scripts/google-apps-script/README.md). No Gemini API key or SMTP password goes into Dogear's frontend or `.env`.

---

## Sound Attribution

- [`public/sounds/page-turn.ogg`](public/sounds/page-turn.ogg) — *Turning a page* by *planish* (via PDSounds), Public Domain / CC0 equivalent: https://commons.wikimedia.org/wiki/File:Turning_a_page.ogg
