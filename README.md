# Dogear

Dogear turns your PDF books into a realistic page-turning book and helps you build a daily reading habit.

## Local Setup

### Prerequisites
- **Node.js** `>= 20.19.0` (tested on Node `v20.20.1`)
- **npm** `>= 10`
- A free **Supabase** project (for Auth, Postgres, and private PDF Storage)

### 1. Install dependencies
```bash
npm install
```

### 2. Create `.env` in the repository root
Copy `.env.example` to `.env` (located at the root of the repo, right next to `package.json`):
```bash
cp .env.example .env
```

Open `.env` and fill in ONLY the two public frontend values from **Supabase Dashboard → Project Settings → API**:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

> **Security note:** Never put a Supabase `service_role` key, AI API key, or PDF files in `.env` or commit them to git.

### 3. Apply Supabase SQL migrations
Run the SQL files in `supabase/migrations/` in order inside **Supabase Dashboard → SQL Editor** (or via the Supabase CLI `supabase db push`):

1. `supabase/migrations/202612130001_initial_schema.sql` — Creates all 8 tables (`books`, `reading_progress`, `highlights`, `notes`, `bookmarks`, `page_text`, `reading_sessions`, `user_settings`), the 1 GB per-user storage quota trigger, and Row Level Security policies.
2. `supabase/migrations/202612130002_storage_books_bucket.sql` — Creates the private `books` bucket (`public = false`, 50 MB file limit, `application/pdf` only) and `storage.objects` policies restricting paths to `{user_id}/{book_id}.pdf`.

### 4. Available scripts
- `npm run dev` — Start the Vite development server
- `npm run typecheck` — Run TypeScript typechecking (`tsc -b`)
- `npm run lint` — Run ESLint across the repository
- `npm run test` — Run the Vitest test suite once
- `npm run build` — Typecheck and build the production bundle in `dist/`

## Deploying for Free

Dogear is a static React + Vite frontend backed by Supabase, so it needs zero custom backend servers.

1. **Cloudflare Pages (Recommended)** — Unlimited free bandwidth, fast global CDN, automatic SPA routing when no `404.html` is present, and clean GitHub integration:
   - Connect your GitHub repo (`YaswanthKumarMallela01/Dogear`)
   - Framework preset: `Vite`
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variables: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Cloudflare Pages → Settings → Environment variables
2. **Vercel** — Free Hobby plan (`vercel.json` is already included for SPA routing); add the same two `VITE_SUPABASE_*` env vars in Project Settings.
3. **Netlify** — Free Starter plan; build command `npm run build`, publish directory `dist`, plus `VITE_SUPABASE_*` env vars.

> After deploying, add your deployed URL (for example `https://dogear.pages.dev`) to **Supabase Dashboard → Authentication → URL Configuration → Site URL / Redirect URLs**.

## Folder Structure

```text
Dogear/
├── .env.example                 # Public Supabase env template
├── .gitignore                   # Ignores node_modules, dist, .env*, *.pdf
├── vercel.json                  # SPA rewrite rules if deploying to Vercel
├── supabase/
│   └── migrations/              # SQL schema, RLS policies, and private storage bucket policies
├── public/
│   └── sounds/                  # CC0 page-turn audio and source attribution (Phase 2)
└── src/
    ├── types/                   # Shared domain types (books, highlights, notes, sessions, settings)
    ├── lib/                     # Env config, Supabase client, IndexedDB cache, PDF & upload helpers
    ├── hooks/                   # React hooks (auth session & logout cache clearing)
    ├── components/              # Auth screen, Setup guide, Library cards & upload/edit/delete modals
    └── pages/                   # LibraryPage (and ReaderPage / StatsPage in upcoming phases)
```

## Library Documentation Check Notes

1. **`page-flip` (StPageFlip) `2.0.7`** — Last published May 2022 (`Nodlik/StPageFlip`), upstream is unmaintained. Recommended alternative `@openpageflip/core` (`0.7.0`, updated Sept 2026) supports edge-only drag so interior text stays selectable; will be prototyped with zoom + selection in Phase 2.
2. **`pdfjs-dist@5.6.205`** — Supports Node `>= 20.19.0`, uses `new TextLayer(...)` + Vite `?url` worker import (`pdfjs-dist/build/pdf.worker.min.mjs?url`), and modern `page.render({ canvas, canvasContext, viewport })`.
3. **`@supabase/supabase-js@2.120.0` + `tus-js-client@4.3.1`** — Paired with Supabase's TUS resumable upload endpoint (`/storage/v1/upload/resumable`) to provide a real-time upload progress bar.
4. **`tesseract.js@7.0.0`** — Uses `createWorker('eng')` directly and returns word bounding boxes (`data.words[].bbox`) for Phase 5 OCR.

## Roadmap

- **Phase 0:** Plan, folder structure, scaffold, `.gitignore`, `README.md`, initial push *(done)*
- **Phase 1:** Auth, Postgres migrations + RLS, private storage bucket, library bookshelf, upload with progress & cover thumbnail *(done)*
- **Phase 2:** Reader core (flip + text selection + zoom prototype, sound, arrows, resume, fullscreen, day/sepia/night themes)
- **Phase 3:** Sharp zoom/pan, magnifier lens, PDF outline TOC, bookmarks
- **Phase 4:** Normalized `(0..1)` highlights, notes, selection copy button, Markdown export
- **Phase 5:** Scanned PDF detection, non-blocking Tesseract OCR worker + `page_text` cache, in-book search
- **Phase 6:** Browser Web Speech API read-aloud with sentence splitting, active highlight, and auto page-turn
- **Phase 7:** Reading habit timer (tab visibility + recent activity), local-date streaks, 30-day chart, ETA, polish & deployment guide
