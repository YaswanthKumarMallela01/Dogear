import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getEnvConfig } from '../lib/env';
import { clearAllCachedPdfs } from '../lib/pdfCache';
import { getSupabaseClient } from '../lib/supabase';

export interface AuthState {
  isConfigured: boolean;
  loading: boolean;
  user: User | null;
  session: Session | null;
  error: string | null;
  notice: string | null;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearMessages: () => void;
}

export function useAuth(): AuthState {
  const env = getEnvConfig();
  const [loading, setLoading] = useState<boolean>(env.isConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!env.isConfigured) {
      return;
    }

    const supabase = getSupabaseClient();
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data, error: sessionErr }) => {
        if (!mounted) return;
        if (sessionErr) {
          setError(sessionErr.message);
        }
        setSession(data.session ?? null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Unable to initialize session.');
        setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [env.isConfigured]);

  const clearMessages = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<boolean> => {
    setError(null);
    setNotice(null);
    const supabase = getSupabaseClient();
    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (authError) {
      setError(authError.message);
      return false;
    }

    setSession(data.session);
    return true;
  }, []);

  const signUp = useCallback(async (email: string, password: string): Promise<boolean> => {
    setError(null);
    setNotice(null);
    const supabase = getSupabaseClient();
    const { data, error: authError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });

    if (authError) {
      setError(authError.message);
      return false;
    }

    if (data.session) {
      setSession(data.session);
      return true;
    }

    setNotice(
      'Account created. Check your email inbox for a confirmation link before signing in.',
    );
    return true;
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setError(null);
    setNotice(null);
    await clearAllCachedPdfs();

    if (!env.isConfigured) {
      setSession(null);
      return;
    }

    const supabase = getSupabaseClient();
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError(signOutError.message);
      return;
    }
    setSession(null);
  }, [env.isConfigured]);

  return {
    isConfigured: env.isConfigured,
    loading,
    user: session?.user ?? null,
    session,
    error,
    notice,
    signIn,
    signUp,
    signOut,
    clearMessages,
  };
}
