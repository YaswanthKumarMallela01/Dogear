import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearOfflineQueue,
  enqueueOfflineProgress,
  enqueueOfflineSessionDelta,
  flushOfflineQueue,
  getOfflineQueueCount,
} from './offlineQueue';

describe('offlineQueue', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('coalesces progress updates and accumulates session deltas offline', async () => {
    enqueueOfflineProgress('u1', 'b1', 12);
    enqueueOfflineProgress('u1', 'b1', 18);
    enqueueOfflineSessionDelta({
      userId: 'u1',
      bookId: 'b1',
      localDate: '2026-12-27',
      deltaSeconds: 60,
      deltaPages: 2,
    });
    enqueueOfflineSessionDelta({
      userId: 'u1',
      bookId: 'b1',
      localDate: '2026-12-27',
      deltaSeconds: 120,
      deltaPages: 4,
    });

    expect(getOfflineQueueCount('u1')).toBe(2);

    const sendProgress = vi.fn().mockResolvedValue(undefined);
    const sendSession = vi.fn().mockResolvedValue(undefined);
    const result = await flushOfflineQueue({ userId: 'u1', sendProgress, sendSession });

    expect(result).toEqual({ flushed: 2, remaining: 0 });
    expect(sendProgress).toHaveBeenCalledWith(expect.objectContaining({ bookId: 'b1', currentPage: 18 }));
    expect(sendSession).toHaveBeenCalledWith({
      bookId: 'b1',
      localDate: '2026-12-27',
      deltaSeconds: 180,
      deltaPages: 6,
    });
    expect(getOfflineQueueCount('u1')).toBe(0);
  });

  it('retains failed items for retry and clears cleanly on logout', async () => {
    enqueueOfflineProgress('u1', 'b1', 25);
    const result = await flushOfflineQueue({
      userId: 'u1',
      sendProgress: vi.fn().mockRejectedValue(new Error('offline')),
      sendSession: vi.fn(),
    });
    expect(result).toEqual({ flushed: 0, remaining: 1 });
    expect(getOfflineQueueCount('u1')).toBe(1);

    clearOfflineQueue('u1');
    expect(getOfflineQueueCount('u1')).toBe(0);
  });
});
