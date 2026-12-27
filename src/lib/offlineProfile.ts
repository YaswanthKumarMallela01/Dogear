import type { AmygdalaUser } from './amygdalaClient';

const KEY = 'dogear:offline_profile:v1';

export interface OfflineProfileSnapshot {
  userId: string;
  amygdalaUser: AmygdalaUser;
  savedAt: string;
}

/**
 * Stores ONLY non-secret display metadata (never tokens or passwords) so a user
 * opening Dogear while genuinely offline can read their locally cached PDFs.
 * Live Amygdala verification runs immediately when connectivity returns.
 */
export function saveOfflineProfile(userId: string, amygdalaUser: AmygdalaUser): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const snapshot: OfflineProfileSnapshot = {
      userId,
      amygdalaUser: {
        id: amygdalaUser.id,
        email: amygdalaUser.email,
        name: amygdalaUser.name ?? null,
        email_verified: Boolean(amygdalaUser.email_verified),
        mfa_enabled: Boolean(amygdalaUser.mfa_enabled),
      },
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota issues cleanly.
  }
}

export function readOfflineProfile(): OfflineProfileSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineProfileSnapshot>;
    if (!parsed.userId || !parsed.amygdalaUser?.email) return null;
    return parsed as OfflineProfileSnapshot;
  } catch {
    return null;
  }
}

export function clearOfflineProfile(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Ignore cleanly.
  }
}
