import { BookOpen, CheckCircle2, Settings2 } from 'lucide-react';
import { getEnvConfig } from './lib/env';

export function App() {
  const env = getEnvConfig();

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="text-lg font-semibold tracking-tight">Dogear</span>
          </div>
          <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent-primary)]">
            Phase 0 Scaffold
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-16">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight">
            A calm place for your PDF books.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            Dogear turns uploaded PDFs into a tactile two-page book spread with sharp zoom,
            highlights, notes, offline caching, OCR for scanned books, read-aloud, and daily
            reading streaks.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <CheckCircle2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Workspace ready</span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                React 19, Vite, TypeScript, Tailwind CSS v4, and Vitest are configured.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Settings2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Supabase connection</span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                {env.isConfigured
                  ? 'Environment variables detected for Phase 1 auth and storage.'
                  : 'Copy .env.example to .env and add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for Phase 1.'}
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
