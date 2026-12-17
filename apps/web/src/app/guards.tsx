import type { Role } from '@ev-share/shared';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { PageLoading } from '@/components/PageLoading';
import { safeRedirectPath } from '@/features/auth/hooks';
import { useAuthStore } from '@/stores/auth';

const SessionLoading = () => <PageLoading label="Checking your session…" />;

/** Pages for signed-in users. Anonymous visitors go to /login and come back afterwards. */
export function RequireAuth({ roles, children }: { roles?: Role[]; children?: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const location = useLocation();

  if (status === 'unknown') return <SessionLoading />;
  if (status === 'anonymous' || !user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (roles && !roles.some((role) => user.roles.includes(role))) {
    return <Navigate to="/" replace />;
  }
  return children ?? <Outlet />;
}

/**
 * Login/register pages. Signed-in users are sent on to `?next=` (same-site paths only) or
 * /account. This is also what moves the user on right after a successful sign-in.
 */
export function GuestOnly({ children }: { children?: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const [searchParams] = useSearchParams();
  if (status === 'unknown') return <SessionLoading />;
  if (status === 'authenticated') {
    return <Navigate to={safeRedirectPath(searchParams.get('next'), '/account')} replace />;
  }
  return children ?? <Outlet />;
}
