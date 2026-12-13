export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB Supabase free tier file limit
export const MAX_TOTAL_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB Supabase free tier storage limit

export interface UploadValidationResult {
  valid: boolean;
  error: string | null;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function isPdfFile(file: Pick<File, 'name' | 'type'>): boolean {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return mime === 'application/pdf' || name.endsWith('.pdf');
}

export function validatePdfForUpload(
  file: Pick<File, 'name' | 'type' | 'size'>,
  currentUsedBytes: number,
): UploadValidationResult {
  if (!isPdfFile(file)) {
    return {
      valid: false,
      error: 'Please choose a PDF file (.pdf).',
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'This file is empty and cannot be uploaded.',
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `This file is ${formatBytes(file.size)}, which exceeds the ${formatBytes(MAX_FILE_SIZE_BYTES)} per-file limit.`,
    };
  }

  const remaining = Math.max(0, MAX_TOTAL_STORAGE_BYTES - currentUsedBytes);
  if (currentUsedBytes + file.size > MAX_TOTAL_STORAGE_BYTES) {
    return {
      valid: false,
      error: `Not enough storage left (${formatBytes(remaining)} remaining of ${formatBytes(MAX_TOTAL_STORAGE_BYTES)}). Delete a book to free space.`,
    };
  }

  return { valid: true, error: null };
}

export function getStorageUsagePercent(usedBytes: number): number {
  if (usedBytes <= 0) return 0;
  return Math.min(100, Math.round((usedBytes / MAX_TOTAL_STORAGE_BYTES) * 1000) / 10);
}
