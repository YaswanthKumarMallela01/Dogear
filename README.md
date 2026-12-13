# Dogear

Dogear turns your PDF books into a realistic page-turning book and helps you build a daily reading habit.

## Local Setup

### Prerequisites
- **Node.js** `>= 20.19.0` (tested on Node `v20.20.1`)
- **npm** `>= 10`
- A **Supabase** project (required starting in Phase 1 for Auth, Postgres, and private Storage)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your public Supabase values:
```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

> **Security note:** Never put a Supabase `service_role` key, AI API key, or PDF files in `.env` or commit them to git.

### 3. Available scripts
- `npm run dev` — Start the Vite development server
- `npm run typecheck` — Run TypeScript typechecking (`tsc -b`)
- `npm run lint` — Run ESLint across the repository
- `npm run test` — Run the Vitest test suite once
- `npm run build` — Typecheck and build the production bundle in `dist/`

## Folder Structure

```text
Dogear/
├── .env.example              # Public Supabase env template
├── .gitignore                # Ignores node_modules, dist, .env*, *.pdf
├── supabase/
│   └── migrations/           # SQL schema, RLS policies, and storage bucket policies (Phase 1+)
├── public/
│   └── sounds/               # CC0 page-turn audio and source attribution (Phase 2)
└── src/
    ├── types/                # Shared domain types (books, highlights, notes, sessions, settings)
    ├── lib/                  # Env config, Supabase client, IndexedDB cache, PDF/OCR/Speech/Stats helpers
    ├── hooks/                # React hooks for auth, library, reader viewport, and habit timer
    ├── components/           # UI building blocks (auth, library, reader, layout)
    └── pages/                # Route/view components (Library, Reader, Stats)
```

## Library Documentation Check Notes

Before building, each requested library's current documentation and maintenance status was reviewed:

1. **`page-flip` (StPageFlip) `2.0.7`** — Last published on npm in May 2022 (`Nodlik/StPageFlip`), upstream is unmaintained, and its default whole-page pointer capture interferes with text selection and zoomed coordinate mapping.
   - **Recommended alternative:** `@openpageflip/core` (`0.7.0`, updated Sept 2026, `benhonda/openpageflip`), a strict-TypeScript successor to `StPageFlip` supporting edge-only drag so interior text remains selectable (or `page-flip` with `useMouseEvents: false` and explicit corner/arrow triggers). Both will be verified directly in the Phase 2 flip + selection + zoom prototype.
2. **`pdfjs-dist`** — Modern versions (`5.x` / `6.x`) removed `renderTextLayer` in favor of `new TextLayer({ textContentSource, container, viewport })` paired with `pdfjs-dist/web/pdf_viewer.css` and Vite's `?url` worker import. `pdfjs-dist@5.6.205` supports Node `>= 20.19.0` cleanly (whereas `6.x` declares Node `>= 22.13`).
3. **`@supabase/supabase-js` (`2.120.0`)** — Standard `.storage.from().upload()` does not emit upload progress callbacks; Phase 1 will pair it with `tus-js-client` against Supabase's resumable TUS upload endpoint for the upload progress bar (up to the 50 MB free-plan per-file limit).
4. **`tesseract.js` (`7.0.0`)** — `createWorker('eng')` loads the language directly (legacy `loadLanguage`/`initialize` calls were removed) and exposes word bounding boxes via `data.words[].bbox`.
5. **Test & Tooling Versions** — `vitest@^4.1.12`, `happy-dom@^21.0.4`, and `typescript@~5.9.3` were selected for clean compatibility with Node `v20.20.1` and `typescript-eslint@8`.

## Roadmap

- **Phase 0:** Plan, folder structure, scaffold, `.gitignore`, `README.md`, initial push
- **Phase 1:** Auth, Postgres migrations + RLS, private storage bucket, library bookshelf, upload with progress & cover thumbnail
- **Phase 2:** Reader core (flip + text selection + zoom prototype, sound, arrows, resume, fullscreen, day/sepia/night themes)
- **Phase 3:** Sharp zoom/pan, magnifier lens, PDF outline table of contents, bookmarks
- **Phase 4:** Normalized `(0..1)` highlights, notes, selection copy button, Markdown export
- **Phase 5:** Scanned PDF detection, non-blocking Tesseract OCR worker + `page_text` cache, in-book search
- **Phase 6:** Browser Web Speech API read-aloud with sentence splitting, active highlight, and auto page-turn
- **Phase 7:** Reading habit timer (tab visibility + recent activity), local-date streaks, 30-day chart, ETA, polish & deployment guide
