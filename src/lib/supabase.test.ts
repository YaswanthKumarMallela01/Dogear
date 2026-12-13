import { describe, expect, it } from 'vitest';
import { getStorageTusEndpoint } from './supabase';

describe('getStorageTusEndpoint', () => {
  it('maps standard Supabase URLs to the direct storage subdomain', () => {
    expect(getStorageTusEndpoint('https://xyzcompany.supabase.co')).toBe(
      'https://xyzcompany.storage.supabase.co/storage/v1/upload/resumable',
    );
  });

  it('uses origin directly for local or custom Supabase instances', () => {
    expect(getStorageTusEndpoint('http://127.0.0.1:54321')).toBe(
      'http://127.0.0.1:54321/storage/v1/upload/resumable',
    );
  });
});
