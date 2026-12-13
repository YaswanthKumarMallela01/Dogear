import { Loader2 } from 'lucide-react';
import { AuthScreen } from './components/auth/AuthScreen';
import { SetupGuide } from './components/setup/SetupGuide';
import { useAuth } from './hooks/useAuth';
import { LibraryPage } from './pages/LibraryPage';

export function App() {
  const auth = useAuth();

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

  return <LibraryPage user={auth.user} onSignOut={auth.signOut} />;
}

export default App;
