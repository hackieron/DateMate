import { focusManager, MutationCache, QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { ApiError } from '@/lib/api';
import { toast } from '@/stores/toast';

export const queryClient = new QueryClient({
  // A safety net: a save that fails is reported even when its screen doesn't show errors.
  // Validation errors (422) are left to the screen, which knows which field they're about.
  mutationCache: new MutationCache({
    onError: (error) => {
      if (!(error instanceof ApiError && error.status === 422)) toast(error.message);
    },
  }),
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

// On phones, treat "app came back to the foreground" like a browser tab regaining focus,
// so stale data (e.g. a partner who joined meanwhile) refreshes right away.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}
