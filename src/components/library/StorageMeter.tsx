import { HardDrive } from 'lucide-react';
import {
  MAX_TOTAL_STORAGE_BYTES,
  formatBytes,
  getStorageUsagePercent,
} from '../../lib/storageLimits';

interface StorageMeterProps {
  usedBytes: number;
}

export function StorageMeter({ usedBytes }: StorageMeterProps) {
  const percent = getStorageUsagePercent(usedBytes);
  const nearLimit = percent >= 85;

  return (
    <div
      className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2"
      aria-label="Storage usage"
    >
      <HardDrive className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
      <div className="min-w-[140px]">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-medium text-[var(--text-primary)]">
            {formatBytes(usedBytes)} / {formatBytes(MAX_TOTAL_STORAGE_BYTES)}
          </span>
          <span className="text-[var(--text-secondary)]">{percent}%</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
          <div
            className={`h-full rounded-full transition-all ${
              nearLimit ? 'bg-amber-600' : 'bg-[var(--accent-primary)]'
            }`}
            style={{ width: `${Math.min(100, percent)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
