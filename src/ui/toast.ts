import { create } from 'zustand';

export interface ToastMessage {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

interface ToastState {
  current: ToastMessage | null;
  show: (message: string, action?: ToastMessage['action']) => void;
  dismiss: () => void;
}

let seq = 0;
let timer: number | null = null;

/**
 * One toast at a time, shown above the tool panel (never over the top of the photo).
 * Use for async results, errors and destructive actions (with "Desfazer").
 */
export const useToast = create<ToastState>((set) => ({
  current: null,
  show: (message, action) => {
    if (timer !== null) window.clearTimeout(timer);
    const toast = { id: ++seq, message, action };
    set({ current: toast });
    timer = window.setTimeout(() => {
      set((s) => (s.current?.id === toast.id ? { current: null } : s));
      timer = null;
    }, action ? 6000 : 4000);
  },
  dismiss: () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    set({ current: null });
  },
}));

export const toast = (message: string, action?: ToastMessage['action']) => useToast.getState().show(message, action);

/**
 * Teaches a hidden gesture once per device: shown the first time it is useful, never again.
 * Skipped while a toast with an action ("Desfazer") is up, so it never hides an undo.
 */
export function hintOnce(key: string, message: string): void {
  try {
    const storageKey = `openpics-hint:${key}`;
    if (localStorage.getItem(storageKey)) return;
    if (useToast.getState().current?.action) return;
    localStorage.setItem(storageKey, '1');
    toast(message);
  } catch {
    // Private mode without storage: no hints.
  }
}
