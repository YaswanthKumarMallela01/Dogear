import { useCallback, useRef, useState } from 'react';

export interface UndoableCommand {
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

const MAX_HISTORY_SIZE = 50;

export function useAnnotationHistory() {
  const undoStackRef = useRef<UndoableCommand[]>([]);
  const redoStackRef = useRef<UndoableCommand[]>([]);
  const busyRef = useRef(false);

  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [lastActionLabel, setLastActionLabel] = useState<string | null>(null);

  const syncFlags = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
    const top = undoStackRef.current[undoStackRef.current.length - 1];
    setLastActionLabel(top ? top.label : null);
  }, []);

  const recordCommand = useCallback(
    (command: UndoableCommand) => {
      const next = [...undoStackRef.current, command];
      if (next.length > MAX_HISTORY_SIZE) {
        next.shift();
      }
      undoStackRef.current = next;
      redoStackRef.current = [];
      syncFlags();
    },
    [syncFlags],
  );

  const undo = useCallback(async (): Promise<boolean> => {
    if (busyRef.current || undoStackRef.current.length === 0) return false;
    const command = undoStackRef.current[undoStackRef.current.length - 1];
    busyRef.current = true;
    try {
      await command.undo();
      undoStackRef.current = undoStackRef.current.slice(0, -1);
      redoStackRef.current = [...redoStackRef.current, command];
      syncFlags();
      return true;
    } finally {
      busyRef.current = false;
    }
  }, [syncFlags]);

  const redo = useCallback(async (): Promise<boolean> => {
    if (busyRef.current || redoStackRef.current.length === 0) return false;
    const command = redoStackRef.current[redoStackRef.current.length - 1];
    busyRef.current = true;
    try {
      await command.redo();
      redoStackRef.current = redoStackRef.current.slice(0, -1);
      undoStackRef.current = [...undoStackRef.current, command];
      syncFlags();
      return true;
    } finally {
      busyRef.current = false;
    }
  }, [syncFlags]);

  const clearHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    syncFlags();
  }, [syncFlags]);

  return {
    canUndo,
    canRedo,
    lastActionLabel,
    recordCommand,
    undo,
    redo,
    clearHistory,
  };
}
