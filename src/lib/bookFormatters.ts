export function calculateProgressPercent(currentPage: number | null, totalPages: number): number {
  if (!currentPage || totalPages <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((currentPage / totalPages) * 100)));
}

export function isBookCompleted(currentPage: number | null, totalPages: number): boolean {
  return totalPages > 0 && currentPage !== null && currentPage >= totalPages;
}

export function formatLastReadDate(isoDate: string | null): string {
  if (!isoDate) return 'Not opened yet';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Not opened yet';
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Formats a user's display name into a warm title-cased first name for the bookshelf welcome bar.
 */
export function formatReaderFirstName(fullName?: string | null): string | null {
  const trimmed = (fullName ?? '').trim();
  if (!trimmed) return null;
  const firstToken = trimmed.split(/\s+/)[0] ?? '';
  if (!firstToken) return null;
  return firstToken.charAt(0).toUpperCase() + firstToken.slice(1).toLowerCase();
}

export function getTimeOfDayGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
