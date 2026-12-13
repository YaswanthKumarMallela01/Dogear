import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useAnnotationHistory } from './useAnnotationHistory';

describe('useAnnotationHistory', () => {
  it('records commands and supports undo and redo in order', async () => {
    let value = 0;
    const { result } = renderHook(() => useAnnotationHistory());

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);

    act(() => {
      value = 10;
      result.current.recordCommand({
        label: 'Add highlight',
        undo: async () => {
          value = 0;
        },
        redo: async () => {
          value = 10;
        },
      });
    });

    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.lastActionLabel).toBe('Add highlight');

    await act(async () => {
      await result.current.undo();
    });
    expect(value).toBe(0);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);

    await act(async () => {
      await result.current.redo();
    });
    expect(value).toBe(10);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });
});
