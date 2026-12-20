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
      className="flex h-9 shrink-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3"
      aria-label="Storage usage"
    >
      <HardDrive className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
      <div className="min-w-[118px]">
        <div className="flex items-center justify-between gap-2 text-[11px] leading-none">
          <span className="whitespace-nowrap font-medium text-[var(--text-primary)]">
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
