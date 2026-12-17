import type { AuthSession, Role } from '@ev-share/shared';
import type { Express } from 'express';
import request from 'supertest';
import { hashPassword } from '../../src/lib/password';
import { prisma } from '../../src/lib/prisma';

export const DEFAULT_PASSWORD = 'violet-kettle-orbit';

let counter = 0;
/** A unique, valid email for each call. */
export const uniqueEmail = (prefix = 'user') => `${prefix}.${Date.now()}.${counter++}@example.in`;

/** Inserts a user directly (bypassing the API) with the given roles and status. */
export async function createUser(
  overrides: {
    email?: string;
    password?: string;
    roles?: Role[];
    status?: 'ACTIVE' | 'SUSPENDED';
    name?: string;
  } = {},
) {
  const email = overrides.email ?? uniqueEmail();
  const password = overrides.password ?? DEFAULT_PASSWORD;
  const user = await prisma.user.create({
    data: {
      email,
      name: overrides.name ?? 'Test User',
      passwordHash: await hashPassword(password),
      roles: overrides.roles ?? ['USER'],
      status: overrides.status ?? 'ACTIVE',
    },
  });
  return { user, email, password };
}

/** Extracts the refresh cookie (name=value) from a response, or undefined if none was set. */
export function refreshCookieFrom(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = raw?.find((value) => value.startsWith('evs_rt='));
  const pair = cookie?.split(';')[0];
  return pair && pair !== 'evs_rt=' ? pair : undefined;
}

/** Signs in through the API and returns the session plus the refresh cookie. */
export async function signIn(app: Express, email: string, password = DEFAULT_PASSWORD) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  if (res.status !== 200)
    throw new Error(`signIn failed: ${res.status} ${JSON.stringify(res.body)}`);
  const session = res.body.data as AuthSession;
  return { session, accessToken: session.accessToken, cookie: refreshCookieFrom(res) ?? '' };
}

/** Creates a user and signs them in. */
export async function createSignedInUser(app: Express, roles: Role[] = ['USER']) {
  const { user, email, password } = await createUser({ roles });
  const signed = await signIn(app, email, password);
  return { user, email, password, ...signed };
}
