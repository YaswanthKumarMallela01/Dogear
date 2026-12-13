export function calculateProgressPercent(currentPage: number | null, totalPages: number): number {
  if (!currentPage || totalPages <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((currentPage / totalPages) * 100)));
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
