import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_SIZE_BYTES,
  MAX_TOTAL_STORAGE_BYTES,
  formatBytes,
  getStorageUsagePercent,
  validatePdfForUpload,
} from './storageLimits';

describe('storageLimits', () => {
  it('accepts a valid PDF within per-file and total quota limits', () => {
    const result = validatePdfForUpload(
      { name: 'book.pdf', type: 'application/pdf', size: 12 * 1024 * 1024 },
      100 * 1024 * 1024,
    );
    expect(result).toEqual({ valid: true, error: null });
  });

  it('rejects non-PDF files', () => {
    const result = validatePdfForUpload(
      { name: 'notes.txt', type: 'text/plain', size: 1024 },
      0,
    );
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/PDF/i);
  });

  it('rejects empty files', () => {
    const result = validatePdfForUpload(
      { name: 'empty.pdf', type: 'application/pdf', size: 0 },
      0,
    );
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/empty/i);
  });

  it('rejects files larger than 50 MB before uploading', () => {
    const result = validatePdfForUpload(
      { name: 'huge.pdf', type: 'application/pdf', size: MAX_FILE_SIZE_BYTES + 1 },
      0,
    );
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/50\.0 MB/);
  });

  it('rejects uploads that would exceed the 1 GB user quota', () => {
    const used = MAX_TOTAL_STORAGE_BYTES - 5 * 1024 * 1024;
    const result = validatePdfForUpload(
      { name: 'book.pdf', type: 'application/pdf', size: 10 * 1024 * 1024 },
      used,
    );
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/1\.00 GB/);
  });

  it('formats byte sizes and usage percentage cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512 * 1024)).toBe('512.0 KB');
    expect(formatBytes(25 * 1024 * 1024)).toBe('25.0 MB');
    expect(formatBytes(MAX_TOTAL_STORAGE_BYTES)).toBe('1.00 GB');
    expect(getStorageUsagePercent(MAX_TOTAL_STORAGE_BYTES / 2)).toBe(50);
  });
});
