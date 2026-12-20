import { BookOpen, Database, KeyRound } from 'lucide-react';
import type { ReaderTheme } from '../../types/domain';
import { ThemeToggle } from '../layout/ThemeToggle';

interface SetupGuideProps {
  theme?: ReaderTheme;
  onThemeChange?: (nextTheme: ReaderTheme) => void;
}

export function SetupGuide({ theme = 'day', onThemeChange }: SetupGuideProps) {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] px-4 py-12 text-[var(--text-primary)]">
      <div className="mx-auto max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="text-lg font-semibold tracking-tight">Dogear</span>
          </div>
          {onThemeChange && <ThemeToggle theme={theme} onChange={onThemeChange} />}
        </div>

        <h1 className="mt-6 text-2xl font-semibold tracking-tight">
          Connect your Supabase project
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          Dogear stores your user account, library metadata, and private PDFs in your own Supabase
          project. Add your public Supabase URL and anon key to get started.
        </p>

        <div className="mt-6 space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <KeyRound className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>1. Create your local .env file</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Copy <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">.env.example</code>{' '}
              to <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">.env</code> in the
              project root and set <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">VITE_SUPABASE_URL</code>,{' '}
              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code>,{' '}
              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">SUPABASE_SECRET_KEY</code>, and{' '}
              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">AMYGDALA_API_KEY</code>.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Database className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>2. Apply SQL migrations</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Run all SQL files in{' '}
              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">supabase/migrations/</code>{' '}
              inside the Supabase SQL Editor to create all tables, Row Level Security policies,
              table grants, the private{' '}
              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">books</code> storage
              bucket, and the Amygdala identity bridge.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
