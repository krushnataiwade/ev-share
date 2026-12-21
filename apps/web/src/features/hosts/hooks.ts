import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { refreshSession } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { hostsApi } from './api';

export const hostKeys = {
  profile: ['host', 'profile'] as const,
  chargers: ['host', 'chargers'] as const,
  earnings: ['host', 'earnings'] as const,
};

export const useIsHost = () => useAuthStore((s) => s.user?.roles.includes('HOST') ?? false);

export function useHostProfile() {
  return useQuery({ queryKey: hostKeys.profile, queryFn: hostsApi.me, enabled: useIsHost() });
}

export function useHostEarnings() {
  return useQuery({
    queryKey: hostKeys.earnings,
    queryFn: hostsApi.earnings,
    enabled: useIsHost(),
  });
}

export function useMyChargers() {
  return useQuery({
    queryKey: hostKeys.chargers,
    queryFn: hostsApi.myChargers,
    enabled: useIsHost(),
  });
}

/**
 * Becoming a host adds the HOST role on the server; the session is refreshed straight away
 * so the new role reaches the access token (and the UI) without signing in again.
 */
export function useBecomeHost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: hostsApi.becomeHost,
    onSuccess: async (profile) => {
      queryClient.setQueryData(hostKeys.profile, profile);
      await refreshSession();
    },
  });
}

export function useUpdateHostProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: hostsApi.update,
    onSuccess: (profile) => queryClient.setQueryData(hostKeys.profile, profile),
  });
}
