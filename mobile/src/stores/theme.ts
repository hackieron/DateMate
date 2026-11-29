import { create } from 'zustand';

import { storage } from '@/stores/auth';

const KEY = 'datemate.theme';

type ThemeState = {
  /** A theme id, or "system" to follow the device's light/dark setting. Saved on this device. Starts pink. */
  themeId: string;
  /** Shown instead of themeId while browsing the theme list. Never saved. */
  previewId: string | null;
  load: () => Promise<void>;
  select: (id: string) => void;
  preview: (id: string | null) => void;
};

export const useThemeStore = create<ThemeState>((set) => ({
  themeId: 'blush',
  previewId: null,
  load: async () => {
    const saved = await storage.get(KEY).catch(() => null);
    if (saved) set({ themeId: saved });
  },
  select: (themeId) => {
    set({ themeId, previewId: null });
    void storage.set(KEY, themeId)?.catch(() => {});
  },
  preview: (previewId) => set({ previewId }),
}));
