import { create } from 'zustand';

export type ToastTone = 'error' | 'success' | 'info';
export type Toast = { id: number; message: string; tone: ToastTone };

/** More than this at once would cover the screen; the oldest goes first. */
const MAX = 3;

let nextId = 1;

type ToastState = {
  toasts: Toast[];
  show: (message: string, tone?: ToastTone) => void;
  dismiss: (id: number) => void;
};

export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  show: (message, tone = 'error') =>
    set((s) =>
      // One failure can be reported from two places. Show it once.
      s.toasts.some((t) => t.message === message)
        ? s
        : { toasts: [...s.toasts, { id: nextId++, message, tone }].slice(-MAX) },
    ),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** For code outside React components. */
export const toast = (message: string, tone?: ToastTone) => useToasts.getState().show(message, tone);
