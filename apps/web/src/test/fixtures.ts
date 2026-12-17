import type { AuthSession, AuthUser } from '@ev-share/shared';

export const testUser: AuthUser = {
  id: '0b6f6a3e-8f1c-4f7a-9a7e-2f4c1d2e3f40',
  email: 'asha@example.com',
  name: 'Asha Rao',
  phone: null,
  roles: ['USER'],
  status: 'ACTIVE',
  createdAt: '2026-12-18T00:00:00.000Z',
};

export function testSession(accessToken = 'access-1'): AuthSession {
  return {
    user: testUser,
    accessToken,
    accessTokenExpiresAt: '2026-12-18T00:15:00.000Z',
  };
}

/** A JSON response in the API envelope format. */
export function envelope(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const ok = (data: unknown, status = 200) => envelope(status, { success: true, data });

export const fail = (status: number, code: string, message: string, details?: unknown) =>
  envelope(status, { success: false, error: { code, message, details } });
