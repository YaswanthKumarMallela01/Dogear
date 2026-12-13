import { lazy, Suspense, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthScreen } from './components/auth/AuthScreen';
import { SetupGuide } from './components/setup/SetupGuide';
import { useAuth } from './hooks/useAuth';
import type { BookWithProgress } from './lib/libraryApi';
import { LibraryPage } from './pages/LibraryPage';

const ReaderPage = lazy(() =>
  import('./pages/ReaderPage').then((mod) => ({ default: mod.ReaderPage })),
);
const StatsPage = lazy(() =>
  import('./pages/StatsPage').then((mod) => ({ default: mod.StatsPage })),
);

export function App() {
  const auth = useAuth();
  const [activeBook, setActiveBook] = useState<BookWithProgress | null>(null);
  const [view, setView] = useState<'library' | 'reader' | 'stats'>('library');
  const [cachedBooks, setCachedBooks] = useState<BookWithProgress[]>([]);

  if (!auth.isConfigured) {
    return <SetupGuide />;
  }

  if (auth.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
      </div>
    );
  }

  if (!auth.user) {
    return (
      <AuthScreen
        error={auth.error}
        notice={auth.notice}
        onSignIn={auth.signIn}
        onSignUp={auth.signUp}
        onClearMessages={auth.clearMessages}
      />
    );
  }

  const loadingFallback = (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
      <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
    </div>
  );

  if (view === 'reader' && activeBook) {
    return (
      <Suspense fallback={loadingFallback}>
        <ReaderPage
          user={auth.user}
          book={activeBook}
          onBack={() => {
            setActiveBook(null);
            setView('library');
          }}
        />
      </Suspense>
    );
  }

  if (view === 'stats') {
    return (
      <Suspense fallback={loadingFallback}>
        <StatsPage
          user={auth.user}
          books={cachedBooks}
          onBack={() => setView('library')}
        />
      </Suspense>
    );
  }

  return (
    <LibraryPage
      user={auth.user}
      onOpenBook={(book) => {
        setActiveBook(book);
        setView('reader');
      }}
      onOpenStats={(books) => {
        setCachedBooks(books);
        setView('stats');
      }}
      onSignOut={async () => {
        setActiveBook(null);
        setView('library');
        await auth.signOut();
      }}
    />
  );
}

export default App;
