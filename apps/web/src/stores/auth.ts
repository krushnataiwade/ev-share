import type { AuthSession, AuthUser } from '@ev-share/shared';
import { create } from 'zustand';

/**
 * Client-side session state (ADR-16: Zustand only for auth/session UI state).
 * The access token lives in memory only, never in localStorage, so injected scripts cannot
 * read it from storage. The refresh token is an httpOnly cookie the page cannot see at all.
 */
export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous';

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  setSession: (session: AuthSession) => void;
  setUser: (user: AuthUser) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'unknown',
  user: null,
  accessToken: null,
  setSession: (session) =>
    set({ status: 'authenticated', user: session.user, accessToken: session.accessToken }),
  setUser: (user) => set({ user }),
  clear: () => set({ status: 'anonymous', user: null, accessToken: null }),
}));
