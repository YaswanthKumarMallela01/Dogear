import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  AMYGDALA_ERROR_CODES,
  AmygdalaHttpError,
  buildOAuthRedirectUrl,
  deleteAmygdalaAccount,
  fetchAmygdalaConfig,
  fetchAmygdalaProfile,
  isSessionExpired,
  linkLegacyAccount,
  loginWithAmygdala,
  logoutFromAmygdala,
  requestAmygdalaPasswordReset,
  requestSupabaseBridgeSession,
  resendLoginOtpChallenge,
  resendSignupOtpChallenge,
  resetAmygdalaPassword,
  restoreAmygdalaSession,
  setMemoryAccessToken,
  setOnSessionExpired,
  signupWithAmygdala,
  storeOAuthCallbackSession,
  updateAmygdalaProfileName,
  verifyLoginOtpChallenge,
  verifyOAuthMfaChallenge,
  verifySignupOtpChallenge,
  type AmygdalaConfig,
  type AmygdalaUser,
  type SessionExpiredInfo,
  type SupabaseBridgeResult,
} from '../lib/amygdalaClient';
import {
  consumePendingAuthDraft,
  consumeTurnstileRedirectToken,
  startSameTabTurnstileVerification,
  verifyHumanWithPopup,
  type PendingAuthDraft,
} from '../lib/amygdalaTurnstile';
import { offerBrowserPasswordSave } from '../lib/credentialManager';
import { getEnvConfig } from '../lib/env';
import { clearAllCachedBooks } from '../lib/libraryApi';
import { extractUrlAuthParams, type InitialUrlAuthState } from '../lib/oauthCallback';
import {
  clearOfflineProfile,
  readOfflineProfile,
  saveOfflineProfile,
  type OfflineProfileSnapshot,
} from '../lib/offlineProfile';
import { clearOfflineQueue } from '../lib/offlineQueue';
import { clearAllCachedPdfs } from '../lib/pdfCache';
import { clearAllCachedSessions } from '../lib/sessionsApi';
import { getSupabaseClient } from '../lib/supabase';

export type AuthBridgeStatus =
  | 'idle'
  | 'linked'
  | 'needs_legacy_verification'
  | 'needs_setup';

const MFA_DISABLED_MESSAGE =
  'Authenticator app verification is disabled in Dogear. Disable TOTP 2FA in Amygdala and use Email OTP verification instead.';

export interface OtpChallengeState {
  mode: 'login' | 'signup';
  token: string;
  email: string;
  maskedEmail?: string;
  projectName?: string;
  password?: string;
  name?: string;
}

export interface OAuthMfaChallengeState {
  mfaToken: string;
  expiresAt?: string | null;
}

export interface AuthState {
  isConfigured: boolean;
  loading: boolean;
  user: User | null;
  session: Session | null;
  amygdalaUser: AmygdalaUser | null;
  authConfig: AmygdalaConfig;
  loginFailureCount: number;
  loginRequiresTurnstile: boolean;
  otpChallenge: OtpChallengeState | null;
  oauthMfaChallenge: OAuthMfaChallengeState | null;
  initialResetToken: string | null;
  initialTurnstileToken: string | null;
  initialAuthDraft: PendingAuthDraft | null;
  bridgeStatus: AuthBridgeStatus;
  bridgeEmail: string | null;
  bridgeErrorCode: string | null;
  bridgeMessage: string | null;
  error: string | null;
  errorCode: string | null;
  notice: string | null;
  isOfflineSession: boolean;
  verifyingSession: boolean;
  signIn: (email: string, password: string, turnstileToken?: string) => Promise<boolean>;
  signUp: (
    email: string,
    password: string,
    name?: string,
    turnstileToken?: string,
  ) => Promise<boolean>;
  verifyWithPopup: () => Promise<string>;
  verifyInTab: (draft: PendingAuthDraft) => void;
  clearPendingTurnstileToken: () => void;
  verifyOtpCode: (code: string) => Promise<boolean>;
  resendOtpCode: () => Promise<boolean>;
  cancelOtpChallenge: () => void;
  verifyOAuthMfa: (code: string) => Promise<boolean>;
  cancelOAuthMfaChallenge: () => void;
  startOAuth: (provider: 'google' | 'github') => void;
  requestPasswordReset: (email: string) => Promise<boolean>;
  confirmPasswordReset: (token: string, newPassword: string) => Promise<boolean>;
  verifyLegacyPassword: (password: string) => Promise<boolean>;
  retryBridge: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfileName: (name: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
  signOut: () => Promise<void>;
  clearMessages: () => void;
}

const DEFAULT_CONFIG: AmygdalaConfig = {
  turnstileSiteKey: null,
  appName: 'Amygdala',
};

let cachedBootPromise: Promise<{
  urlParams: InitialUrlAuthState;
  configPromise: Promise<AmygdalaConfig>;
  restored: {
    accessToken: string;
    user: AmygdalaUser;
    bridge?: SupabaseBridgeResult;
    bridgeError?: { code: string; error: string };
  } | null;
  otpChallenge: OtpChallengeState | null;
  oauthMfaChallenge?: OAuthMfaChallengeState | null;
  oauthError: string | null;
  oauthErrorCode: string | null;
  bootNetworkError?: boolean;
  turnstileRedirectToken: string | null;
  authDraft: PendingAuthDraft | null;
}> | null = null;

function hasPendingUrlAuthParams(): boolean {
  if (typeof window === 'undefined') return false;
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);
  const searchParams = new URLSearchParams(window.location.search);
  return (
    hashParams.has('access_token') ||
    hashParams.has('refresh_token') ||
    hashParams.has('auth_error') ||
    hashParams.has('error_code') ||
    hashParams.has('mfa_required') ||
    hashParams.has('mfa_token') ||
    hashParams.has('turnstile_token') ||
    hashParams.has('token') ||
    searchParams.has('auth_error') ||
    searchParams.has('error_code') ||
    searchParams.has('reset_token') ||
    searchParams.has('token')
  );
}

function buildOptimisticSession(snapshot: OfflineProfileSnapshot): Session {
  return {
    access_token: '',
    refresh_token: '',
    expires_in: 0,
    token_type: 'bearer',
    user: {
      id: snapshot.userId,
      email: snapshot.amygdalaUser.email,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: { name: snapshot.amygdalaUser.name ?? undefined },
      created_at: snapshot.savedAt,
    } as User,
  } as Session;
}

function runBootSequenceOnce(currentSupabaseUserId: string | null) {
  if (cachedBootPromise) {
    return cachedBootPromise;
  }

  cachedBootPromise = (async () => {
    const turnstileRedirectToken = consumeTurnstileRedirectToken();
    const rawDraft = consumePendingAuthDraft();
    const urlParams = extractUrlAuthParams();
    // Never block startup session restore or book loading on Render /config.
    const configPromise = fetchAmygdalaConfig().catch(() => DEFAULT_CONFIG);

    if (urlParams.oauthError) {
      return {
        urlParams,
        configPromise,
        restored: null,
        otpChallenge: null,
        oauthMfaChallenge: null,
        oauthError: urlParams.oauthError,
        oauthErrorCode:
          urlParams.oauthErrorCode ??
          (/blocked by amygdala/i.test(urlParams.oauthError)
            ? AMYGDALA_ERROR_CODES.USER_BLOCKED
            : /revoked|expired/i.test(urlParams.oauthError)
              ? AMYGDALA_ERROR_CODES.SESSION_REVOKED
              : null),
        turnstileRedirectToken: null,
        authDraft: rawDraft,
      };
    }

    if (urlParams.oauthMfaRequired && urlParams.oauthMfaToken) {
      return {
        urlParams,
        configPromise,
        restored: null,
        otpChallenge: null,
        oauthMfaChallenge: {
          mfaToken: urlParams.oauthMfaToken,
          expiresAt: urlParams.oauthMfaExpiresAt,
        },
        oauthError: null,
        oauthErrorCode: null,
        turnstileRedirectToken: null,
        authDraft: null,
      };
    }

    if (urlParams.oauthAccessToken) {
      try {
        const sessionRes = await storeOAuthCallbackSession({
          accessToken: urlParams.oauthAccessToken,
          refreshToken: urlParams.oauthRefreshToken,
        });
        return {
          urlParams,
          configPromise,
          restored: sessionRes,
          otpChallenge: null,
          oauthError: null,
          oauthErrorCode: null,
          turnstileRedirectToken: null,
          authDraft: null,
        };
      } catch (err: unknown) {
        return {
          urlParams,
          configPromise,
          restored: null,
          otpChallenge: null,
          oauthError: err instanceof Error ? err.message : 'Unable to complete OAuth sign-in.',
          oauthErrorCode: err instanceof AmygdalaHttpError ? (err.code ?? null) : null,
          turnstileRedirectToken: null,
          authDraft: rawDraft,
        };
      }
    }

    // Auto-complete signup or login immediately on return from same-tab human verification.
    if (turnstileRedirectToken && rawDraft && rawDraft.email && rawDraft.password) {
      try {
        if (rawDraft.mode === 'signup') {
          const res = await signupWithAmygdala({
            email: rawDraft.email.trim(),
            password: rawDraft.password,
            name: rawDraft.name.trim(),
            turnstileToken: turnstileRedirectToken,
          });
          if (res.otpRequired) {
            return {
              urlParams,
              configPromise,
              restored: null,
              otpChallenge: {
                mode: 'signup',
                token: res.signupOtpToken ?? res.otpToken ?? '',
                email: rawDraft.email.trim(),
                maskedEmail: res.maskedEmail,
                projectName: res.projectName,
                password: rawDraft.password,
                name: rawDraft.name.trim(),
              },
              oauthError: null,
              oauthErrorCode: null,
              turnstileRedirectToken: null,
              authDraft: null,
            };
          }
          if (res.mfaRequired) {
            return {
              urlParams,
              configPromise,
              restored: null,
              otpChallenge: null,
              oauthError: MFA_DISABLED_MESSAGE,
              oauthErrorCode: 'MFA_NOT_SUPPORTED',
              turnstileRedirectToken: null,
              authDraft: rawDraft,
            };
          }
          void offerBrowserPasswordSave({
            email: rawDraft.email.trim(),
            password: rawDraft.password,
            name: rawDraft.name.trim() || res.user.name || undefined,
          });
          return {
            urlParams,
            configPromise,
            restored: res,
            otpChallenge: null,
            oauthError: null,
            oauthErrorCode: null,
            turnstileRedirectToken: null,
            authDraft: null,
          };
        }

        const res = await loginWithAmygdala({
          email: rawDraft.email.trim(),
          password: rawDraft.password,
          turnstileToken: turnstileRedirectToken,
        });
        if (res.otpRequired) {
          return {
            urlParams,
            configPromise,
            restored: null,
            otpChallenge: {
              mode: 'login',
              token: res.otpToken ?? res.signupOtpToken ?? '',
              email: rawDraft.email.trim(),
              maskedEmail: res.maskedEmail,
              projectName: res.projectName,
              password: rawDraft.password,
            },
            oauthError: null,
            oauthErrorCode: null,
            turnstileRedirectToken: null,
            authDraft: null,
          };
        }
        if (res.mfaRequired) {
          return {
            urlParams,
            configPromise,
            restored: null,
            otpChallenge: null,
            oauthError: MFA_DISABLED_MESSAGE,
            oauthErrorCode: 'MFA_NOT_SUPPORTED',
            turnstileRedirectToken: null,
            authDraft: rawDraft,
          };
        }
        void offerBrowserPasswordSave({
          email: rawDraft.email.trim(),
          password: rawDraft.password,
          name: res.user.name ?? undefined,
        });
        return {
          urlParams,
          configPromise,
          restored: res,
          otpChallenge: null,
          oauthError: null,
          oauthErrorCode: null,
          turnstileRedirectToken: null,
          authDraft: null,
        };
      } catch (err: unknown) {
        return {
          urlParams,
          configPromise,
          restored: null,
          otpChallenge: null,
          oauthError:
            err instanceof Error
              ? err.message
              : rawDraft.mode === 'signup'
                ? 'Unable to create account.'
                : 'Unable to sign in.',
          oauthErrorCode: err instanceof AmygdalaHttpError ? (err.code ?? null) : null,
          turnstileRedirectToken: null,
          authDraft: rawDraft,
        };
      }
    }

    let restored: {
      accessToken: string;
      user: AmygdalaUser;
      bridge?: SupabaseBridgeResult;
      bridgeError?: { code: string; error: string };
    } | null = null;
    let bootError: string | null = null;
    let bootErrorCode: string | null = null;
    let bootNetworkError = false;
    try {
      restored = await restoreAmygdalaSession({
        includeBridge: true,
        currentSupabaseUserId,
        rethrowNetworkError: true,
      });
    } catch (err: unknown) {
      if (
        err instanceof AmygdalaHttpError &&
        (err.code === AMYGDALA_ERROR_CODES.USER_BLOCKED ||
          err.code === AMYGDALA_ERROR_CODES.SESSION_REVOKED)
      ) {
        bootError = err.message;
        bootErrorCode = err.code;
      } else if (
        err instanceof AmygdalaHttpError &&
        (err.code === 'NETWORK_ERROR' || err.status === 503)
      ) {
        bootNetworkError = true;
      }
    }
    return {
      urlParams,
      configPromise,
      restored,
      otpChallenge: null,
      oauthError: bootError,
      oauthErrorCode: bootErrorCode,
      bootNetworkError,
      turnstileRedirectToken,
      authDraft: turnstileRedirectToken ? rawDraft : null,
    };
  })();

  return cachedBootPromise;
}

export function resetAuthBootCacheForTests(): void {
  cachedBootPromise = null;
}

export function useAuth(): AuthState {
  const env = getEnvConfig();
  const [initialSnap] = useState<OfflineProfileSnapshot | null>(() =>
    env.isConfigured && !hasPendingUrlAuthParams() ? readOfflineProfile() : null,
  );
  const startsOffline =
    Boolean(initialSnap) && typeof navigator !== 'undefined' && navigator.onLine === false;

  const [loading, setLoading] = useState<boolean>(env.isConfigured && !initialSnap);
  const [verifyingSession, setVerifyingSession] = useState<boolean>(
    env.isConfigured && Boolean(initialSnap) && !startsOffline,
  );
  const [session, setSession] = useState<Session | null>(() =>
    initialSnap ? buildOptimisticSession(initialSnap) : null,
  );
  const [amygdalaUser, setAmygdalaUser] = useState<AmygdalaUser | null>(() =>
    initialSnap ? initialSnap.amygdalaUser : null,
  );
  const [authConfig, setAuthConfig] = useState<AmygdalaConfig>(DEFAULT_CONFIG);
  const [loginFailureCount, setLoginFailureCount] = useState<number>(0);
  const [loginRequiresTurnstile, setLoginRequiresTurnstile] = useState<boolean>(false);
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);
  const [oauthMfaChallenge, setOAuthMfaChallenge] = useState<OAuthMfaChallengeState | null>(null);
  const [initialResetToken, setInitialResetToken] = useState<string | null>(null);
  const [initialTurnstileToken, setInitialTurnstileToken] = useState<string | null>(null);
  const [initialAuthDraft, setInitialAuthDraft] = useState<PendingAuthDraft | null>(null);

  const [bridgeStatus, setBridgeStatus] = useState<AuthBridgeStatus>(() =>
    initialSnap ? 'linked' : 'idle',
  );
  const [bridgeEmail, setBridgeEmail] = useState<string | null>(null);
  const [bridgeErrorCode, setBridgeErrorCode] = useState<string | null>(null);
  const [bridgeMessage, setBridgeMessage] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isOfflineSession, setIsOfflineSession] = useState(startsOffline);
  const lastLiveCheckRef = useRef<number>(0);
  const optimisticBootActiveRef = useRef<boolean>(Boolean(initialSnap));

  const clearLocalSessionState = useCallback(async () => {
    optimisticBootActiveRef.current = false;
    setVerifyingSession(false);
    setMemoryAccessToken(null);
    clearOfflineProfile();
    clearAllCachedBooks();
    clearAllCachedSessions();
    await clearAllCachedPdfs().catch(() => null);
    if (env.isConfigured) {
      const supabase = getSupabaseClient();
      await supabase.auth.signOut({ scope: 'local' }).catch(() => null);
    }
    setAmygdalaUser(null);
    setSession(null);
    setIsOfflineSession(false);
    setOtpChallenge(null);
    setOAuthMfaChallenge(null);
    setBridgeStatus('idle');
    setBridgeEmail(null);
    setBridgeErrorCode(null);
    setBridgeMessage(null);
  }, [env.isConfigured]);

  const applyBridgeResult = useCallback(async (result: SupabaseBridgeResult) => {
    const supabase = getSupabaseClient();
    if (result.status === 'needs_legacy_verification') {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => null);
      setSession(null);
      setBridgeStatus('needs_legacy_verification');
      setBridgeEmail(result.email);
      setBridgeErrorCode(null);
      setBridgeMessage(null);
      return;
    }

    if (result.session) {
      const { data, error: setSessionError } = await supabase.auth.setSession({
        access_token: result.session.access_token,
        refresh_token: result.session.refresh_token,
      });
      if (setSessionError || !data.session) {
        throw new Error(setSessionError?.message ?? 'Could not activate library session.');
      }
      setSession(data.session);
    } else {
      const { data } = await supabase.auth.getSession();
      setSession(data.session ?? null);
    }

    setBridgeStatus('linked');
    setBridgeEmail(null);
    setBridgeErrorCode(null);
    setBridgeMessage(null);
  }, []);

  const syncSupabaseSession = useCallback(async () => {
    const supabase = getSupabaseClient();
    const {
      data: { session: currentSbSession },
    } = await supabase.auth.getSession();

    try {
      const result = await requestSupabaseBridgeSession(currentSbSession?.user?.id ?? null);
      await applyBridgeResult(result);
    } catch (err: unknown) {
      if (
        err instanceof AmygdalaHttpError &&
        (err.code === 'BRIDGE_NOT_CONFIGURED' || err.code === 'MIGRATION_REQUIRED')
      ) {
        setBridgeStatus('needs_setup');
        setBridgeErrorCode(err.code);
        setBridgeMessage(err.message);
        return;
      }
      setError(err instanceof Error ? err.message : 'Could not connect your library session.');
    }
  }, [applyBridgeResult]);

  useEffect(() => {
    if (!env.isConfigured) {
      return;
    }

    const supabase = getSupabaseClient();
    let mounted = true;

    setOnSessionExpired((info?: SessionExpiredInfo) => {
      if (!mounted) return;
      void clearLocalSessionState();
      setError(info?.message ?? 'Your authentication session expired. Please sign in again.');
      setErrorCode(info?.code ?? AMYGDALA_ERROR_CODES.SESSION_REVOKED);
    });

    supabase.auth
      .getSession()
      .then(({ data }) => data.session?.user?.id ?? null)
      .catch(() => null)
      .then((localSbUserId) => runBootSequenceOnce(localSbUserId))
      .then(async (boot) => {
        if (!mounted) return;
        void boot.configPromise.then((loadedConfig) => {
          if (mounted) {
            setAuthConfig(loadedConfig);
          }
        });
        if (boot.urlParams.resetToken) {
          setInitialResetToken(boot.urlParams.resetToken);
        }
        if (boot.turnstileRedirectToken) {
          setInitialTurnstileToken(boot.turnstileRedirectToken);
        }
        if (boot.authDraft) {
          setInitialAuthDraft(boot.authDraft);
        }
        if (boot.otpChallenge) {
          setOtpChallenge(boot.otpChallenge);
        }
        if (boot.oauthMfaChallenge) {
          setOAuthMfaChallenge(boot.oauthMfaChallenge);
        }
        if (boot.oauthError) {
          setError(boot.oauthError);
          setErrorCode(boot.oauthErrorCode);
          await clearLocalSessionState();
          if (mounted) {
            setLoading(false);
          }
          return;
        }
        if (boot.restored) {
          optimisticBootActiveRef.current = false;
          lastLiveCheckRef.current = Date.now();
          setIsOfflineSession(false);
          setAmygdalaUser(boot.restored.user);
          if (boot.restored.bridge) {
            await applyBridgeResult(boot.restored.bridge);
          } else if (boot.restored.bridgeError) {
            if (
              boot.restored.bridgeError.code === 'BRIDGE_NOT_CONFIGURED' ||
              boot.restored.bridgeError.code === 'MIGRATION_REQUIRED'
            ) {
              setBridgeStatus('needs_setup');
              setBridgeErrorCode(boot.restored.bridgeError.code);
              setBridgeMessage(boot.restored.bridgeError.error);
            } else {
              setError(boot.restored.bridgeError.error);
            }
          } else {
            await syncSupabaseSession();
          }
          if (mounted) {
            setVerifyingSession(false);
          }
        } else if (
          boot.bootNetworkError ||
          (typeof navigator !== 'undefined' && navigator.onLine === false)
        ) {
          // Offline-first fallback: allow reading locally cached IndexedDB PDFs when offline or unreachable.
          // Live Amygdala verification runs immediately as soon as the browser reconnects.
          optimisticBootActiveRef.current = false;
          const offlineSnap = readOfflineProfile();
          if (offlineSnap) {
            setIsOfflineSession(true);
            setAmygdalaUser(offlineSnap.amygdalaUser);
            setBridgeStatus('linked');
            setSession(buildOptimisticSession(offlineSnap));
          } else {
            await clearLocalSessionState();
          }
          if (mounted) {
            setVerifyingSession(false);
          }
        } else {
          await clearLocalSessionState();
        }
        if (mounted) {
          setLoading(false);
          setVerifyingSession(false);
        }
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        optimisticBootActiveRef.current = false;
        setError(err instanceof Error ? err.message : 'Unable to initialize session.');
        setLoading(false);
        setVerifyingSession(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      if (nextSession === null && optimisticBootActiveRef.current) return;
      setSession(nextSession);
    });

    return () => {
      mounted = false;
      setOnSessionExpired(null);
      subscription.unsubscribe();
    };
  }, [applyBridgeResult, clearLocalSessionState, env.isConfigured, syncSupabaseSession]);

  // Keep non-secret display profile cached for offline reading resume only when online & verified.
  useEffect(() => {
    if (!env.isConfigured || isOfflineSession || verifyingSession || !amygdalaUser || !session?.user?.id) return;
    if (bridgeStatus !== 'linked') return;
    saveOfflineProfile(session.user.id, amygdalaUser);
  }, [amygdalaUser, bridgeStatus, env.isConfigured, isOfflineSession, session?.user?.id, verifyingSession]);

  // Live session & profile validation against Amygdala GET /v1/auth/me on tab focus/visibility return.
  useEffect(() => {
    if (!env.isConfigured || !amygdalaUser) {
      return;
    }

    let cancelled = false;
    const validateLiveSession = () => {
      if (verifyingSession) return;
      if (document.visibilityState === 'hidden') return;
      if (isSessionExpired()) {
        void clearLocalSessionState();
        setError('Your session has expired. Please sign in again.');
        setErrorCode(AMYGDALA_ERROR_CODES.SESSION_REVOKED);
        return;
      }
      const now = Date.now();
      if (now - lastLiveCheckRef.current < 10_000) return;
      lastLiveCheckRef.current = now;

      void fetchAmygdalaProfile()
        .then((fresh) => {
          if (cancelled) return;
          setAmygdalaUser(fresh);
        })
        .catch(() => {
          // Blocked/revoked responses are already cleared & surfaced via setOnSessionExpired.
        });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        validateLiveSession();
      }
    };

    const onOnlineReconnect = () => {
      if (isOfflineSession) {
        void restoreAmygdalaSession({
          includeBridge: true,
          currentSupabaseUserId: session?.user?.id ?? null,
        })
          .then(async (restored) => {
            if (cancelled) return;
            if (!restored) {
              await clearLocalSessionState();
              setError('Your session expired while offline. Please sign in again.');
              setErrorCode(AMYGDALA_ERROR_CODES.SESSION_REVOKED);
              return;
            }
            setIsOfflineSession(false);
            setAmygdalaUser(restored.user);
            if (restored.bridge) {
              await applyBridgeResult(restored.bridge);
            }
          })
          .catch(async (err: unknown) => {
            if (cancelled) return;
            if (
              err instanceof AmygdalaHttpError &&
              (err.code === AMYGDALA_ERROR_CODES.USER_BLOCKED ||
                err.code === AMYGDALA_ERROR_CODES.SESSION_REVOKED)
            ) {
              await clearLocalSessionState();
              setError(err.message);
              setErrorCode(err.code);
            }
          });
      } else {
        validateLiveSession();
      }
    };

    window.addEventListener('focus', validateLiveSession);
    window.addEventListener('online', onOnlineReconnect);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', validateLiveSession);
      window.removeEventListener('online', onOnlineReconnect);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [amygdalaUser, applyBridgeResult, clearLocalSessionState, env.isConfigured, isOfflineSession, session?.user?.id, verifyingSession]);

  const clearMessages = useCallback(() => {
    setError(null);
    setErrorCode(null);
    setNotice(null);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string, turnstileToken?: string): Promise<boolean> => {
      setError(null);
      setNotice(null);
      const trimmedEmail = email.trim();
      try {
        const res = await loginWithAmygdala({
          email: trimmedEmail,
          password,
          ...(turnstileToken ? { turnstileToken } : {}),
        });

        if (res.otpRequired) {
          setOtpChallenge({
            mode: 'login',
            token: res.otpToken ?? res.signupOtpToken ?? '',
            email: trimmedEmail,
            maskedEmail: res.maskedEmail,
            projectName: res.projectName,
            password,
          });
          return true;
        }

        if (res.mfaRequired) {
          setOtpChallenge(null);
          setError(MFA_DISABLED_MESSAGE);
          setErrorCode('MFA_NOT_SUPPORTED');
          return false;
        }

        setLoginFailureCount(0);
        setLoginRequiresTurnstile(false);
        setOtpChallenge(null);
        void offerBrowserPasswordSave({
          email: trimmedEmail,
          password,
          name: res.user.name ?? undefined,
        });
        setAmygdalaUser(res.user);
        lastLiveCheckRef.current = Date.now();
        await syncSupabaseSession();
        return true;
      } catch (err: unknown) {
        if (
          err instanceof AmygdalaHttpError &&
          err.code === AMYGDALA_ERROR_CODES.USER_BLOCKED
        ) {
          await clearLocalSessionState();
          setError(err.message);
          setErrorCode(err.code);
          return false;
        }
        setLoginFailureCount((prev) => prev + 1);
        if (
          err instanceof AmygdalaHttpError &&
          err.status === 403 &&
          /turnstile|captcha|verif|human|bot/i.test(err.message)
        ) {
          setLoginRequiresTurnstile(true);
          setInitialTurnstileToken(null);
        }
        setError(err instanceof Error ? err.message : 'Unable to sign in.');
        setErrorCode(err instanceof AmygdalaHttpError ? (err.code ?? null) : null);
        return false;
      }
    },
    [clearLocalSessionState, syncSupabaseSession],
  );

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      name?: string,
      turnstileToken?: string,
    ): Promise<boolean> => {
      setError(null);
      setNotice(null);
      const trimmedName = (name ?? '').trim();
      if (!trimmedName) {
        setError('Please enter your name.');
        return false;
      }
      try {
        const res = await signupWithAmygdala({
          email: email.trim(),
          password,
          name: trimmedName,
          turnstileToken: turnstileToken ?? '',
        });
        setInitialTurnstileToken(null);
        setInitialAuthDraft(null);
        if (res.otpRequired) {
          setOtpChallenge({
            mode: 'signup',
            token: res.signupOtpToken ?? res.otpToken ?? '',
            email: email.trim(),
            maskedEmail: res.maskedEmail,
            projectName: res.projectName,
            password,
            name: trimmedName,
          });
          return true;
        }
        if (res.mfaRequired) {
          setOtpChallenge(null);
          setError(MFA_DISABLED_MESSAGE);
          setErrorCode('MFA_NOT_SUPPORTED');
          return false;
        }
        setLoginFailureCount(0);
        setLoginRequiresTurnstile(false);
        setOtpChallenge(null);
        void offerBrowserPasswordSave({
          email: email.trim(),
          password,
          name: trimmedName || res.user.name || undefined,
        });
        setAmygdalaUser(res.user);
        lastLiveCheckRef.current = Date.now();
        await syncSupabaseSession();
        return true;
      } catch (err: unknown) {
        if (
          err instanceof AmygdalaHttpError &&
          err.code === AMYGDALA_ERROR_CODES.USER_BLOCKED
        ) {
          await clearLocalSessionState();
          setError(err.message);
          setErrorCode(err.code);
          return false;
        }
        if (
          err instanceof AmygdalaHttpError &&
          err.status === 403 &&
          /turnstile|captcha|verif|human|bot/i.test(err.message)
        ) {
          setInitialTurnstileToken(null);
        }
        setError(err instanceof Error ? err.message : 'Unable to create account.');
        setErrorCode(err instanceof AmygdalaHttpError ? (err.code ?? null) : null);
        return false;
      }
    },
    [clearLocalSessionState, syncSupabaseSession],
  );

  const verifyWithPopup = useCallback((): Promise<string> => {
    return verifyHumanWithPopup({
      baseUrl: authConfig.amygdalaBaseUrl,
    });
  }, [authConfig.amygdalaBaseUrl]);

  const verifyInTab = useCallback(
    (draft: PendingAuthDraft) => {
      startSameTabTurnstileVerification({
        draft,
        baseUrl: authConfig.amygdalaBaseUrl,
      });
    },
    [authConfig.amygdalaBaseUrl],
  );

  const clearPendingTurnstileToken = useCallback(() => {
    setInitialTurnstileToken(null);
    setInitialAuthDraft(null);
  }, []);

  const verifyOtpCode = useCallback(
    async (code: string): Promise<boolean> => {
      if (!otpChallenge) {
        setError('Verification session expired. Please try again.');
        return false;
      }
      if (!otpChallenge.token) {
        setError('Missing OTP verification token. Please sign in again.');
        return false;
      }
      setError(null);
      setNotice(null);
      try {
        const res =
          otpChallenge.mode === 'signup'
            ? await verifySignupOtpChallenge({
                signupOtpToken: otpChallenge.token,
                code: code.trim(),
              })
            : await verifyLoginOtpChallenge({
                otpToken: otpChallenge.token,
                code: code.trim(),
              });

        if (res.otpRequired) {
          setOtpChallenge((prev) =>
            prev
              ? {
                  ...prev,
                  token:
                    (prev.mode === 'signup' ? res.signupOtpToken : res.otpToken) ??
                    res.otpToken ??
                    res.signupOtpToken ??
                    prev.token,
                  maskedEmail: res.maskedEmail ?? prev.maskedEmail,
                  projectName: res.projectName ?? prev.projectName,
                }
              : null,
          );
          return true;
        }

        if (res.mfaRequired) {
          setOtpChallenge(null);
          setError(MFA_DISABLED_MESSAGE);
          setErrorCode('MFA_NOT_SUPPORTED');
          return false;
        }

        if (otpChallenge.password) {
          void offerBrowserPasswordSave({
            email: otpChallenge.email,
            password: otpChallenge.password,
            name: otpChallenge.name || res.user.name || undefined,
          });
        }
        setLoginFailureCount(0);
        setLoginRequiresTurnstile(false);
        setOtpChallenge(null);
        setAmygdalaUser(res.user);
        lastLiveCheckRef.current = Date.now();
        await syncSupabaseSession();
        return true;
      } catch (err: unknown) {
        if (
          err instanceof AmygdalaHttpError &&
          err.code === AMYGDALA_ERROR_CODES.USER_BLOCKED
        ) {
          await clearLocalSessionState();
          setError(err.message);
          setErrorCode(err.code);
          return false;
        }
        const rawMessage = err instanceof Error ? err.message : 'Invalid verification code.';
        const friendlyMessage = /^invalid token\.?$/i.test(rawMessage.trim())
          ? 'Invalid token — your two-factor challenge may have expired or been rejected by Amygdala. Please go back and sign in again.'
          : rawMessage;
        setError(friendlyMessage);
        setErrorCode(err instanceof AmygdalaHttpError ? (err.code ?? null) : null);
        return false;
      }
    },
    [clearLocalSessionState, otpChallenge, syncSupabaseSession],
  );

  const resendOtpCode = useCallback(async (): Promise<boolean> => {
    if (!otpChallenge || !otpChallenge.token) {
      setError('Verification session expired. Please try again.');
      return false;
    }
    setError(null);
    setNotice(null);
    try {
      const res =
        otpChallenge.mode === 'signup'
          ? await resendSignupOtpChallenge(otpChallenge.token)
          : await resendLoginOtpChallenge(otpChallenge.token);

      const nextToken =
        (otpChallenge.mode === 'signup' ? res.signupOtpToken : res.otpToken) ??
        res.otpToken ??
        res.signupOtpToken;
      if (nextToken || res.maskedEmail || res.projectName) {
        setOtpChallenge((prev) =>
          prev
            ? {
                ...prev,
                token: nextToken ?? prev.token,
                maskedEmail: res.maskedEmail ?? prev.maskedEmail,
                projectName: res.projectName ?? prev.projectName,
              }
            : null,
        );
      }
      setNotice(
        res.message?.trim() ||
          `A new 6-digit code was sent to ${res.maskedEmail ?? otpChallenge.maskedEmail ?? otpChallenge.email}.`,
      );
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not resend verification code.');
      return false;
    }
  }, [otpChallenge]);

  const cancelOtpChallenge = useCallback(() => {
    setOtpChallenge(null);
    setError(null);
    setNotice(null);
  }, []);

  const startOAuth = useCallback((provider: 'google' | 'github') => {
    setError(null);
    setNotice(null);
    window.location.assign(buildOAuthRedirectUrl(provider));
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    setError(null);
    setNotice(null);
    try {
      const res = await requestAmygdalaPasswordReset(email.trim());
      setNotice(
        res.message ??
          'If an email/password account matches, check your inbox and spam folder. (Google sign-in accounts do not use a reset email.)',
      );
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send reset email.');
      return false;
    }
  }, []);

  const confirmPasswordReset = useCallback(
    async (token: string, newPassword: string): Promise<boolean> => {
      setError(null);
      setNotice(null);
      try {
        await resetAmygdalaPassword(token.trim(), newPassword);
        setInitialResetToken(null);
        setNotice('Password updated cleanly. You can now sign in with your new password.');
        return true;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Could not reset password.');
        return false;
      }
    },
    [],
  );

  const verifyLegacyPassword = useCallback(
    async (password: string): Promise<boolean> => {
      setError(null);
      try {
        const result = await linkLegacyAccount(password);
        await applyBridgeResult(result);
        return true;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Could not verify previous password.');
        return false;
      }
    },
    [applyBridgeResult],
  );

  const retryBridge = useCallback(async () => {
    setError(null);
    await syncSupabaseSession();
  }, [syncSupabaseSession]);

  const refreshProfile = useCallback(async () => {
    const fresh = await fetchAmygdalaProfile();
    setAmygdalaUser(fresh);
  }, []);

  const updateProfileName = useCallback(async (name: string) => {
    const updated = await updateAmygdalaProfileName(name.trim());
    setAmygdalaUser(updated);
  }, []);

  const verifyOAuthMfa = useCallback(
    async (code: string): Promise<boolean> => {
      if (!oauthMfaChallenge) {
        setError('Two-factor session expired. Please sign in again.');
        return false;
      }
      if (oauthMfaChallenge.expiresAt) {
        const expMs = Date.parse(oauthMfaChallenge.expiresAt);
        if (Number.isFinite(expMs) && Date.now() >= expMs) {
          setOAuthMfaChallenge(null);
          setError('Your two-factor verification challenge has expired. Please sign in again.');
          setErrorCode(AMYGDALA_ERROR_CODES.SESSION_REVOKED);
          return false;
        }
      }
      setError(null);
      setNotice(null);
      try {
        const res = await verifyOAuthMfaChallenge({
          mfaToken: oauthMfaChallenge.mfaToken,
          code: code.trim(),
        });
        setOAuthMfaChallenge(null);
        setAmygdalaUser(res.user);
        lastLiveCheckRef.current = Date.now();
        await syncSupabaseSession();
        return true;
      } catch (err: unknown) {
        if (
          err instanceof AmygdalaHttpError &&
          err.code === AMYGDALA_ERROR_CODES.USER_BLOCKED
        ) {
          await clearLocalSessionState();
          setError(err.message);
          setErrorCode(err.code);
          return false;
        }
        setError(err instanceof Error ? err.message : 'Invalid verification code.');
        setErrorCode(err instanceof AmygdalaHttpError ? (err.code ?? null) : null);
        return false;
      }
    },
    [clearLocalSessionState, oauthMfaChallenge, syncSupabaseSession],
  );

  const cancelOAuthMfaChallenge = useCallback(() => {
    setOAuthMfaChallenge(null);
    setError(null);
    setErrorCode(null);
    setNotice(null);
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setError(null);
    setErrorCode(null);
    setNotice(null);
    setOtpChallenge(null);
    setOAuthMfaChallenge(null);
    clearOfflineProfile();
    if (session?.user?.id) {
      clearOfflineQueue(session.user.id);
    }
    clearAllCachedBooks();
    clearAllCachedSessions();
    await clearAllCachedPdfs();
    await logoutFromAmygdala();
    setMemoryAccessToken(null);
    setAmygdalaUser(null);
    setIsOfflineSession(false);
    setBridgeStatus('idle');
    setBridgeEmail(null);
    setBridgeErrorCode(null);
    setBridgeMessage(null);

    if (!env.isConfigured) {
      setSession(null);
      return;
    }

    const supabase = getSupabaseClient();
    await supabase.auth.signOut({ scope: 'local' }).catch(() => null);
    setSession(null);
  }, [env.isConfigured, session]);

  const deleteAccount = useCallback(async (): Promise<void> => {
    await deleteAmygdalaAccount();
    clearOfflineProfile();
    if (session?.user?.id) {
      clearOfflineQueue(session.user.id);
    }
    clearAllCachedBooks();
    clearAllCachedSessions();
    await clearAllCachedPdfs();
    setMemoryAccessToken(null);
    setAmygdalaUser(null);
    setIsOfflineSession(false);
    setBridgeStatus('idle');
    setBridgeEmail(null);
    setBridgeErrorCode(null);
    setBridgeMessage(null);

    if (env.isConfigured) {
      const supabase = getSupabaseClient();
      await supabase.auth.signOut({ scope: 'local' }).catch(() => null);
    }
    setSession(null);
  }, [env.isConfigured, session]);

  return {
    isConfigured: env.isConfigured,
    loading,
    user: session?.user ?? null,
    session,
    amygdalaUser,
    authConfig,
    loginFailureCount,
    loginRequiresTurnstile,
    otpChallenge,
    oauthMfaChallenge,
    initialResetToken,
    initialTurnstileToken,
    initialAuthDraft,
    bridgeStatus,
    bridgeEmail,
    bridgeErrorCode,
    bridgeMessage,
    error,
    errorCode,
    notice,
    isOfflineSession,
    verifyingSession,
    signIn,
    signUp,
    verifyWithPopup,
    verifyInTab,
    clearPendingTurnstileToken,
    verifyOtpCode,
    resendOtpCode,
    cancelOtpChallenge,
    verifyOAuthMfa,
    cancelOAuthMfaChallenge,
    startOAuth,
    requestPasswordReset,
    confirmPasswordReset,
    verifyLegacyPassword,
    retryBridge,
    refreshProfile,
    updateProfileName,
    deleteAccount,
    signOut,
    clearMessages,
  };
}
