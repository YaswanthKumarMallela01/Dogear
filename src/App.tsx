import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { SetupGuide } from './components/setup/SetupGuide';
import { useAuth } from './hooks/useAuth';
import type { BookWithProgress } from './lib/libraryApi';
import { readOfflineProfile } from './lib/offlineProfile';
import { createDefaultUserSettings, fetchUserSettings, saveUserSettings } from './lib/settingsApi';
import { applyTheme, getStoredTheme } from './lib/theme';
import type { ReaderTheme } from './types/domain';

const loadAuthScreen = () =>
  import('./components/auth/AuthScreen').then((mod) => ({ default: mod.AuthScreen }));
const loadLibraryPage = () =>
  import('./pages/LibraryPage').then((mod) => ({ default: mod.LibraryPage }));

if (typeof window !== 'undefined') {
  if (readOfflineProfile()) {
    void loadLibraryPage();
  } else {
    void loadAuthScreen();
  }
}

const AuthScreen = lazy(loadAuthScreen);
const LegacyLinkScreen = lazy(() =>
  import('./components/auth/LegacyLinkScreen').then((mod) => ({ default: mod.LegacyLinkScreen })),
);
const LibraryPage = lazy(loadLibraryPage);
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
  const [theme, setTheme] = useState<ReaderTheme>(() => getStoredTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const handleThemeChange = useCallback(
    async (nextTheme: ReaderTheme, persistRemote: boolean = true) => {
      setTheme(nextTheme);
      applyTheme(nextTheme);

      if (!persistRemote || !auth.user) return;
      try {
        const current = await fetchUserSettings(auth.user.id).catch(() =>
          createDefaultUserSettings(auth.user!.id),
        );
        if (current.theme !== nextTheme) {
          await saveUserSettings({ ...current, theme: nextTheme });
        }
      } catch {
        // Local theme still applies even if remote settings sync fails.
      }
    },
    [auth.user],
  );

  if (!auth.isConfigured) {
    return (
      <SetupGuide
        theme={theme}
        onThemeChange={(next) => void handleThemeChange(next, false)}
      />
    );
  }

  if (auth.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
      </div>
    );
  }

  const loadingFallback = (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
      <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
    </div>
  );

  if (
    auth.amygdalaUser &&
    (auth.bridgeStatus === 'needs_legacy_verification' || auth.bridgeStatus === 'needs_setup')
  ) {
    return (
      <Suspense fallback={loadingFallback}>
        <LegacyLinkScreen
          mode={auth.bridgeStatus}
          email={auth.bridgeEmail ?? auth.amygdalaUser.email}
          error={auth.error}
          bridgeErrorCode={auth.bridgeErrorCode}
          bridgeMessage={auth.bridgeMessage}
          theme={theme}
          onThemeChange={(next) => void handleThemeChange(next, false)}
          onVerifyLegacyPassword={auth.verifyLegacyPassword}
          onRetryBridge={auth.retryBridge}
          onSignOut={async () => {
            setActiveBook(null);
            setView('library');
            await auth.signOut();
          }}
        />
      </Suspense>
    );
  }

  if (!auth.amygdalaUser || !auth.user) {
    return (
      <Suspense fallback={loadingFallback}>
        <AuthScreen
          key={`${auth.initialResetToken ?? 'no-reset'}:${auth.initialTurnstileToken ? 'ts' : 'no-ts'}:${auth.initialAuthDraft ? `${auth.initialAuthDraft.mode}:${auth.initialAuthDraft.email}` : 'no-draft'}`}
          error={auth.error}
          errorCode={auth.errorCode}
          notice={auth.notice}
          theme={theme}
          loginRequiresTurnstile={auth.loginRequiresTurnstile}
          initialTurnstileToken={auth.initialTurnstileToken}
          initialAuthDraft={auth.initialAuthDraft}
          otpChallenge={auth.otpChallenge}
          oauthMfaChallenge={auth.oauthMfaChallenge}
          initialResetToken={auth.initialResetToken}
          onThemeChange={(next) => void handleThemeChange(next, false)}
          onSignIn={auth.signIn}
          onSignUp={auth.signUp}
          onVerifyPopup={auth.verifyWithPopup}
          onVerifyInTab={auth.verifyInTab}
          onClearTurnstileToken={auth.clearPendingTurnstileToken}
          onVerifyOtp={auth.verifyOtpCode}
          onResendOtp={auth.resendOtpCode}
          onCancelOtp={auth.cancelOtpChallenge}
          onVerifyOAuthMfa={auth.verifyOAuthMfa}
          onCancelOAuthMfa={auth.cancelOAuthMfaChallenge}
          onOAuth={auth.startOAuth}
          onRequestPasswordReset={auth.requestPasswordReset}
          onConfirmPasswordReset={auth.confirmPasswordReset}
          onClearMessages={auth.clearMessages}
        />
      </Suspense>
    );
  }

  if (view === 'reader' && activeBook) {
    return (
      <Suspense fallback={loadingFallback}>
        <ReaderPage
          user={auth.user}
          book={activeBook}
          onThemeSync={(next) => {
            setTheme(next);
            applyTheme(next);
          }}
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
          theme={theme}
          onThemeChange={(next) => void handleThemeChange(next, true)}
          onBack={() => setView('library')}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={loadingFallback}>
      <LibraryPage
        user={auth.user}
        amygdalaUser={auth.amygdalaUser}
        isOffline={auth.isOfflineSession}
        verifyingSession={auth.verifyingSession}
        theme={theme}
        onThemeChange={(next, persist = true) => void handleThemeChange(next, persist)}
        onOpenBook={(book) => {
          setActiveBook(book);
          setView('reader');
        }}
        onOpenStats={(books) => {
          setCachedBooks(books);
          setView('stats');
        }}
        onUpdateProfileName={auth.updateProfileName}
        onDeleteAccount={auth.deleteAccount}
        onSignOut={async () => {
          setActiveBook(null);
          setView('library');
          await auth.signOut();
        }}
      />
    </Suspense>
  );
}

export default App;
