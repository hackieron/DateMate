import { useMutation } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';

import { api } from '@/lib/api';
import { queryClient } from '@/lib/query-client';
import { useAuth, type User } from '@/stores/auth';

/** Your name and picture also show up in the profile and couple data. */
function onUserSaved(user: User) {
  useAuth.setState({ user });
  queryClient.invalidateQueries({ queryKey: ['profile'] });
  queryClient.invalidateQueries({ queryKey: ['couple'] });
}

export function useSaveName() {
  return useMutation({
    mutationFn: (name: string) => api<User>('/me', { method: 'PATCH', body: { name } }),
    onSuccess: onUserSaved,
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { current_password?: string; password: string; password_confirmation: string }) =>
      api<{ user: User }>('/me/password', { method: 'PUT', body: input }),
    onSuccess: ({ user }) => useAuth.setState({ user }),
  });
}

/** Opens the photo library and uploads the choice. Resolves to null if the user cancels. */
export function useUploadAvatar() {
  return useMutation({
    mutationFn: async () => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
        base64: true,
      });
      const image = result.canceled ? null : result.assets[0].base64;
      return image ? api<User>('/me/avatar', { method: 'PUT', body: { image } }) : null;
    },
    onSuccess: (user) => user && onUserSaved(user),
  });
}

export function useRemoveAvatar() {
  return useMutation({
    mutationFn: () => api<User>('/me/avatar', { method: 'DELETE' }),
    onSuccess: onUserSaved,
  });
}
