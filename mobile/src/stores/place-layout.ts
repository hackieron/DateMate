import { create } from 'zustand';

import { storage } from '@/stores/auth';

const KEY = 'datemate.placeLayout';

export type PlaceLayout = 'row' | 'card';

type State = {
  /** How lists of spots are shown, everywhere in the app. Saved on this device. */
  layout: PlaceLayout;
  load: () => Promise<void>;
  setLayout: (layout: PlaceLayout) => void;
};

let loaded = false;

export const usePlaceLayout = create<State>((set) => ({
  layout: 'row',
  load: async () => {
    if (loaded) return;
    loaded = true;
    if ((await storage.get(KEY).catch(() => null)) === 'card') set({ layout: 'card' });
  },
  setLayout: (layout) => {
    loaded = true;
    set({ layout });
    void storage.set(KEY, layout)?.catch(() => {});
  },
}));
