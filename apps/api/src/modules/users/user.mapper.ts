import type { AuthUser } from '@ev-share/shared';

/**
 * The only user columns ever read for API responses. Using an explicit `select` everywhere
 * guarantees the password hash can never leak into a response (PROJECT_CONTEXT §14).
 */
export const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  phone: true,
  roles: true,
  status: true,
  createdAt: true,
} as const;

interface PublicUserRow {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  roles: AuthUser['roles'];
  status: AuthUser['status'];
  createdAt: Date;
}

export function toAuthUser(row: PublicUserRow): AuthUser {
  return { ...row, createdAt: row.createdAt.toISOString() };
}
