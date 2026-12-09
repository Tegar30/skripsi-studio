import { useRef, useState, useCallback } from "react";

interface EditorHistoryState {
  past: string[];
  future: string[];
  lastHtml: string;
}

interface EditorHistoryCallbacks {
  getHtml: () => string;
  setHtml: (html: string) => void;
  onHistoryChange?: () => void;
}

interface UseEditorHistoryResult {
  canUndo: boolean;
  canRedo: boolean;
  reset: (html: string) => void;
  pushSnapshot: () => void;
  handleInput: () => void;
  undo: () => void;
  redo: () => void;
}

const MAX_HISTORY_SIZE = 50;
const DEBOUNCE_MS = 400;

/**
 * Editor history hook dengan debounced snapshot + undo/redo stack.
 * Zero DOM coupling: operates via getHtml/setHtml callbacks.
 */
export function useEditorHistory(
  callbacks: EditorHistoryCallbacks
): UseEditorHistoryResult {
  const { getHtml, setHtml, onHistoryChange } = callbacks;

  const historyRef = useRef<EditorHistoryState>({
    past: [],
    future: [],
    lastHtml: "",
  });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const syncFlags = useCallback(() => {
    const h = historyRef.current;
    setCanUndo(h.past.length > 0);
    setCanRedo(h.future.length > 0);
  }, []);

  const flushPending = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
      historyRef.current.lastHtml = getHtml();
    }
  }, [getHtml]);

  const reset = useCallback(
    (html: string) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      historyRef.current = { past: [], future: [], lastHtml: html };
      syncFlags();
    },
    [syncFlags]
  );

  const pushSnapshot = useCallback(() => {
    flushPending();
    const html = getHtml();
    const h = historyRef.current;
    if (h.past[h.past.length - 1] !== html) {
      h.past = [...h.past.slice(-MAX_HISTORY_SIZE + 1), html];
    }
    h.future = [];
    h.lastHtml = html;
    syncFlags();
  }, [flushPending, getHtml, syncFlags]);

  const handleInput = useCallback(() => {
    const h = historyRef.current;
    if (!timerRef.current) {
      if (h.past[h.past.length - 1] !== h.lastHtml) {
        h.past = [...h.past.slice(-MAX_HISTORY_SIZE + 1), h.lastHtml];
      }
      h.future = [];
      syncFlags();
    } else {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      historyRef.current.lastHtml = getHtml();
    }, DEBOUNCE_MS);
  }, [getHtml, syncFlags]);

  const undo = useCallback(() => {
    flushPending();
    const h = historyRef.current;
    if (h.past.length === 0) return;
    const prev = h.past.pop()!;
    h.future.push(getHtml());
    setHtml(prev);
    h.lastHtml = prev;
    syncFlags();
    onHistoryChange?.();
  }, [flushPending, getHtml, setHtml, syncFlags, onHistoryChange]);

  const redo = useCallback(() => {
    flushPending();
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const next = h.future.pop()!;
    h.past.push(getHtml());
    setHtml(next);
    h.lastHtml = next;
    syncFlags();
    onHistoryChange?.();
  }, [flushPending, getHtml, setHtml, syncFlags, onHistoryChange]);

  return {
    canUndo,
    canRedo,
    reset,
    pushSnapshot,
    handleInput,
    undo,
    redo,
  };
}
