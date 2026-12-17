import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useAuthStore } from '@/stores/auth';
import { authApi } from './api';

/** Only same-site paths are allowed as post-login targets (prevents open redirects). */
export function safeRedirectPath(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return fallback;
  }
  return next;
}

export function useLogin() {
  const setSession = useAuthStore((s) => s.setSession);
  return useMutation({ mutationFn: authApi.login, onSuccess: setSession });
}

export function useRegister() {
  const setSession = useAuthStore((s) => s.setSession);
  return useMutation({ mutationFn: authApi.register, onSuccess: setSession });
}

export function useLogout() {
  const clear = useAuthStore((s) => s.clear);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: authApi.logout,
    // Sign out locally even if the network call fails: the user asked to leave.
    onSettled: async () => {
      // Leave the page first: clearing the session while a protected page is still rendered
      // would let its guard redirect to /login. flushSync commits the navigation right away
      // instead of in a transition.
      await navigate('/', { flushSync: true });
      clear();
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'system' });
    },
  });
}

export function useUpdateProfile() {
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({ mutationFn: authApi.updateProfile, onSuccess: setUser });
}

export function useChangePassword() {
  return useMutation({ mutationFn: authApi.changePassword });
}
