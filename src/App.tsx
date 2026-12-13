import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthScreen } from './components/auth/AuthScreen';
import { SetupGuide } from './components/setup/SetupGuide';
import { useAuth } from './hooks/useAuth';
import type { BookWithProgress } from './lib/libraryApi';
import { LibraryPage } from './pages/LibraryPage';
import { ReaderPage } from './pages/ReaderPage';

export function App() {
  const auth = useAuth();
  const [activeBook, setActiveBook] = useState<BookWithProgress | null>(null);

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

  if (activeBook) {
    return (
      <ReaderPage
        user={auth.user}
        book={activeBook}
        onBack={() => setActiveBook(null)}
      />
    );
  }

  return (
    <LibraryPage
      user={auth.user}
      onOpenBook={(book) => setActiveBook(book)}
      onSignOut={async () => {
        setActiveBook(null);
        await auth.signOut();
      }}
    />
  );
}

export default App;
