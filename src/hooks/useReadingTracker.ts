import { useEffect, useRef } from 'react';
import { getLocalDateKey } from '../lib/habitStats';
import { recordReadingSessionDelta } from '../lib/sessionsApi';

const INACTIVITY_WINDOW_MS = 60_000;
const FLUSH_INTERVAL_SECONDS = 15;

export function isActiveReadingWindow(params: {
  visibilityState: DocumentVisibilityState;
  nowMs: number;
  lastActivityMs: number;
  isSpeaking: boolean;
}): boolean {
  if (params.visibilityState !== 'visible') return false;
  if (params.isSpeaking) return true;
  return params.nowMs - params.lastActivityMs <= INACTIVITY_WINDOW_MS;
}

interface UseReadingTrackerParams {
  userId: string;
  bookId: string;
  currentPage: number;
  enabled: boolean;
  isSpeaking: boolean;
  onSessionSynced?: (deltaSeconds: number, deltaPages: number, localDate: string) => void;
}

/**
 * Counts reading time only when the tab is visible and the user has been active recently
 * (or read-aloud is actively playing), and periodically flushes deltas to Supabase.
 */
export function useReadingTracker({
  userId,
  bookId,
  currentPage,
  enabled,
  isSpeaking,
  onSessionSynced,
}: UseReadingTrackerParams): void {
  const lastActivityRef = useRef<number>(0);
  const pendingSecondsRef = useRef(0);
  const pendingPagesRef = useRef(0);
  const visitedPagesRef = useRef<Set<number>>(new Set());
  const isSpeakingRef = useRef(isSpeaking);
  const onSyncedRef = useRef(onSessionSynced);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
    onSyncedRef.current = onSessionSynced;
  }, [isSpeaking, onSessionSynced]);

  // Count distinct pages opened in this reading session.
  useEffect(() => {
    if (!enabled) return;
    lastActivityRef.current = Date.now();
    if (!visitedPagesRef.current.has(currentPage)) {
      const hadPrevious = visitedPagesRef.current.size > 0;
      visitedPagesRef.current.add(currentPage);
      if (hadPrevious) {
        pendingPagesRef.current += 1;
      }
    }
  }, [currentPage, enabled]);

  useEffect(() => {
    if (!enabled) return;
    lastActivityRef.current = Date.now();

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const flush = async () => {
      const deltaSeconds = pendingSecondsRef.current;
      const deltaPages = pendingPagesRef.current;
      if (deltaSeconds === 0 && deltaPages === 0) return;

      pendingSecondsRef.current = 0;
      pendingPagesRef.current = 0;
      const localDate = getLocalDateKey();

      try {
        await recordReadingSessionDelta({
          userId,
          bookId,
          localDate,
          deltaSeconds,
          deltaPages,
        });
        onSyncedRef.current?.(deltaSeconds, deltaPages, localDate);
      } catch {
        // Re-queue deltas if temporary network failure occurs.
        pendingSecondsRef.current += deltaSeconds;
        pendingPagesRef.current += deltaPages;
      }
    };

    const tickInterval = window.setInterval(() => {
      if (
        isActiveReadingWindow({
          visibilityState: document.visibilityState,
          nowMs: Date.now(),
          lastActivityMs: lastActivityRef.current,
          isSpeaking: isSpeakingRef.current,
        })
      ) {
        pendingSecondsRef.current += 1;
        if (pendingSecondsRef.current >= FLUSH_INTERVAL_SECONDS) {
          void flush();
        }
      }
    }, 1000);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flush();
      } else {
        markActive();
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'keydown',
      'mousedown',
      'wheel',
      'touchstart',
    ];
    for (const evt of events) {
      window.addEventListener(evt, markActive, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onVisibility);

    return () => {
      window.clearInterval(tickInterval);
      for (const evt of events) {
        window.removeEventListener(evt, markActive);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onVisibility);
      void flush();
    };
  }, [bookId, enabled, userId]);
}
