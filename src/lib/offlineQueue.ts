export interface OfflineProgressEntry {
  bookId: string;
  currentPage: number;
  updatedAt: string;
}

export interface OfflineSessionEntry {
  bookId: string;
  localDate: string;
  deltaSeconds: number;
  deltaPages: number;
}

interface OfflineQueueData {
  progress: Record<string, OfflineProgressEntry>;
  sessions: Record<string, OfflineSessionEntry>;
}

function queueKey(userId: string): string {
  return `dogear:offline_queue:${userId}`;
}

function readQueue(userId: string): OfflineQueueData {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { progress: {}, sessions: {} };
  }
  try {
    const raw = window.localStorage.getItem(queueKey(userId));
    if (!raw) return { progress: {}, sessions: {} };
    const parsed = JSON.parse(raw) as Partial<OfflineQueueData>;
    return {
      progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
    };
  } catch {
    return { progress: {}, sessions: {} };
  }
}

function writeQueue(userId: string, data: OfflineQueueData): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const total = Object.keys(data.progress).length + Object.keys(data.sessions).length;
    if (total === 0) {
      window.localStorage.removeItem(queueKey(userId));
    } else {
      window.localStorage.setItem(queueKey(userId), JSON.stringify(data));
    }
  } catch {
    // Ignore storage quota issues cleanly.
  }
}

export function enqueueOfflineProgress(userId: string, bookId: string, currentPage: number): void {
  const queue = readQueue(userId);
  queue.progress[bookId] = {
    bookId,
    currentPage: Math.max(1, Math.floor(currentPage)),
    updatedAt: new Date().toISOString(),
  };
  writeQueue(userId, queue);
}

export function enqueueOfflineSessionDelta(params: {
  userId: string;
  bookId: string;
  localDate: string;
  deltaSeconds: number;
  deltaPages: number;
}): void {
  const safeSeconds = Math.max(0, Math.floor(params.deltaSeconds));
  const safePages = Math.max(0, Math.floor(params.deltaPages));
  if (safeSeconds === 0 && safePages === 0) return;

  const queue = readQueue(params.userId);
  const key = `${params.bookId}:${params.localDate}`;
  const prev = queue.sessions[key];
  queue.sessions[key] = {
    bookId: params.bookId,
    localDate: params.localDate,
    deltaSeconds: (prev?.deltaSeconds ?? 0) + safeSeconds,
    deltaPages: (prev?.deltaPages ?? 0) + safePages,
  };
  writeQueue(params.userId, queue);
}

export function getOfflineQueueCount(userId: string): number {
  const queue = readQueue(userId);
  return Object.keys(queue.progress).length + Object.keys(queue.sessions).length;
}

export function clearOfflineQueue(userId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(queueKey(userId));
  } catch {
    // Ignore cleanly.
  }
}

export async function flushOfflineQueue(params: {
  userId: string;
  sendProgress: (entry: OfflineProgressEntry) => Promise<void>;
  sendSession: (entry: OfflineSessionEntry) => Promise<void>;
}): Promise<{ flushed: number; remaining: number }> {
  const queue = readQueue(params.userId);
  const nextProgress: Record<string, OfflineProgressEntry> = { ...queue.progress };
  const nextSessions: Record<string, OfflineSessionEntry> = { ...queue.sessions };
  let flushed = 0;

  for (const [bookId, entry] of Object.entries(queue.progress)) {
    try {
      await params.sendProgress(entry);
      delete nextProgress[bookId];
      flushed += 1;
    } catch {
      // Keep queued for next reconnect.
    }
  }

  for (const [key, entry] of Object.entries(queue.sessions)) {
    try {
      await params.sendSession(entry);
      delete nextSessions[key];
      flushed += 1;
    } catch {
      // Keep queued for next reconnect.
    }
  }

  writeQueue(params.userId, { progress: nextProgress, sessions: nextSessions });
  return {
    flushed,
    remaining: Object.keys(nextProgress).length + Object.keys(nextSessions).length,
  };
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /failed to fetch|network|offline|load failed|timeout/i.test(msg);
}
