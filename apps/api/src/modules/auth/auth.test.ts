import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { sha256 } from '../../lib/crypto';
import { prisma } from '../../lib/prisma';
import { signAccessToken } from '../../lib/tokens';
import {
  createUser,
  DEFAULT_PASSWORD,
  refreshCookieFrom,
  signIn,
  uniqueEmail,
} from '../../../tests/helpers/auth';
import { resetDatabase } from '../../../tests/helpers/db';

const app = createApp();
const ORIGIN = 'http://localhost:5173';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const refreshWith = (cookie: string) =>
  request(app).post('/api/v1/auth/refresh').set('Origin', ORIGIN).set('Cookie', cookie);

describe('POST /auth/register', () => {
  it('creates the account, returns a session and sets a hardened refresh cookie', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Asha Rao', email: '  Asha@Example.IN ', password: DEFAULT_PASSWORD });

    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({
      email: 'asha@example.in',
      name: 'Asha Rao',
      roles: ['USER'],
      status: 'ACTIVE',
      phone: null,
    });
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);

    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('evs_rt='),
    );
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);

    const stored = await prisma.refreshToken.findFirstOrThrow();
    const raw = refreshCookieFrom(res)!.slice('evs_rt='.length);
    expect(stored.tokenHash).toBe(sha256(raw)); // only the hash is stored
    expect(stored.tokenHash).not.toBe(raw);
  });

  it('rejects a duplicate email regardless of case', async () => {
    await createUser({ email: 'asha@example.in' });
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Asha', email: 'ASHA@example.in', password: DEFAULT_PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('returns field-level validation errors', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'A', email: 'nope', password: 'password123' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = (res.body.error.details as { path: string }[]).map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });
});

describe('POST /auth/login', () => {
  it('signs in with correct credentials and records the login time', async () => {
    const { email, user } = await createUser();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: DEFAULT_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(user.id);
    expect(refreshCookieFrom(res)).toBeDefined();
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.lastLoginAt).not.toBeNull();
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { email } = await createUser();
    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'wrong-password-1' });
    const unknownEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: uniqueEmail('ghost'), password: DEFAULT_PASSWORD });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });

  it('reveals suspension only after a correct password', async () => {
    const { email } = await createUser({ status: 'SUSPENDED' });
    const wrong = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'wrong-password-1' });
    const right = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: DEFAULT_PASSWORD });
    expect(wrong.status).toBe(401);
    expect(right.status).toBe(403);
    expect(refreshCookieFrom(right)).toBeUndefined();
  });
});

describe('GET /auth/me and access tokens', () => {
  it('returns the current user for a valid access token', async () => {
    const { email, user } = await createUser();
    const { accessToken } = await signIn(app, email);
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: user.id, email });
  });

  it('rejects missing, malformed, expired, foreign-signed and alg=none tokens', async () => {
    const { user } = await createUser();
    const expired = jwt.sign({ roles: ['USER'] }, process.env.JWT_ACCESS_SECRET!, {
      subject: user.id,
      issuer: 'ev-share-api',
      audience: 'ev-share-web',
      expiresIn: -10,
    });
    const foreign = jwt.sign({ roles: ['ADMIN'] }, 'some-other-secret-that-is-long-enough-xx', {
      subject: user.id,
      issuer: 'ev-share-api',
      audience: 'ev-share-web',
    });
    const none = jwt.sign(
      { roles: ['ADMIN'], sub: user.id, iss: 'ev-share-api', aud: 'ev-share-web' },
      '',
      {
        algorithm: 'none',
      },
    );
    for (const header of [
      undefined,
      'Bearer',
      'Bearer not.a.jwt',
      `Bearer ${expired}`,
      `Bearer ${foreign}`,
      `Bearer ${none}`,
    ]) {
      const req = request(app).get('/api/v1/auth/me');
      const res = await (header ? req.set('Authorization', header) : req);
      expect(res.status, `header: ${header}`).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('accepts a token it signed itself (sanity check for the rejection cases above)', async () => {
    const { user } = await createUser();
    const { token } = signAccessToken({ userId: user.id, roles: ['USER'] });
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});

describe('POST /auth/refresh (rotation and reuse detection)', () => {
  it('rotates the refresh token: new cookie, old one revoked and linked to its replacement', async () => {
    const { email } = await createUser();
    const { cookie: first } = await signIn(app, email);

    const res = await refreshWith(first);
    expect(res.status).toBe(200);
    const second = refreshCookieFrom(res)!;
    expect(second).toBeDefined();
    expect(second).not.toBe(first);

    const old = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: sha256(first.slice('evs_rt='.length)) },
    });
    const current = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: sha256(second.slice('evs_rt='.length)) },
    });
    expect(old.revokedAt).not.toBeNull();
    expect(old.replacedById).toBe(current.id);
    expect(current.familyId).toBe(old.familyId);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('treats reuse of a rotated token as theft and revokes the whole session family', async () => {
    const { email } = await createUser();
    const { cookie: stolen } = await signIn(app, email);
    const legit = refreshCookieFrom(await refreshWith(stolen))!; // the real user rotates

    const replay = await refreshWith(stolen); // the attacker replays the old token
    expect(replay.status).toBe(401);
    expect(refreshCookieFrom(replay)).toBeUndefined(); // cookie cleared

    const afterTheft = await refreshWith(legit); // even the latest token is now dead
    expect(afterTheft.status).toBe(401);
    expect(await prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
  });

  it('leaves other logins of the same user untouched when one family is revoked', async () => {
    const { email } = await createUser();
    const laptop = await signIn(app, email);
    const phone = await signIn(app, email);
    await refreshWith(laptop.cookie);
    await refreshWith(laptop.cookie); // reuse → laptop family revoked
    expect((await refreshWith(phone.cookie)).status).toBe(200);
  });

  it('rejects a missing, unknown or expired refresh token', async () => {
    const { email, user } = await createUser();
    expect((await request(app).post('/api/v1/auth/refresh').set('Origin', ORIGIN)).status).toBe(
      401,
    );
    expect((await refreshWith('evs_rt=not-a-real-token')).status).toBe(401);

    const { cookie } = await signIn(app, email);
    await prisma.refreshToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await refreshWith(cookie)).status).toBe(401);
  });

  it('re-reads roles from the database, so a new role applies on the next refresh', async () => {
    const { email, user } = await createUser();
    const { cookie } = await signIn(app, email);
    await prisma.user.update({ where: { id: user.id }, data: { roles: ['USER', 'HOST'] } });

    const res = await refreshWith(cookie);
    expect(res.body.data.user.roles).toEqual(['USER', 'HOST']);
    const claims = jwt.decode(res.body.data.accessToken) as { roles: string[] };
    expect(claims.roles).toEqual(['USER', 'HOST']);
  });

  it('refuses to refresh a suspended user and revokes their session', async () => {
    const { email, user } = await createUser();
    const { cookie } = await signIn(app, email);
    await prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });

    expect((await refreshWith(cookie)).status).toBe(403);
    expect(await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } })).toBe(
      0,
    );
  });

  it('rejects refresh and logout from a foreign origin (CSRF defence)', async () => {
    const { email } = await createUser();
    const { cookie } = await signIn(app, email);
    for (const path of ['/api/v1/auth/refresh', '/api/v1/auth/logout']) {
      const res = await request(app)
        .post(path)
        .set('Origin', 'https://evil.example')
        .set('Cookie', cookie);
      expect(res.status, path).toBe(403);
    }
    expect((await refreshWith(cookie)).status).toBe(200); // still valid: nothing happened
  });
});

describe('POST /auth/logout', () => {
  it('revokes the session and clears the cookie', async () => {
    const { email } = await createUser();
    const { cookie } = await signIn(app, email);
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie);
    expect(res.status).toBe(204);
    expect((res.headers['set-cookie'] as unknown as string[])[0]).toMatch(/evs_rt=;/);
    expect((await refreshWith(cookie)).status).toBe(401);
  });

  it('succeeds without a cookie (idempotent)', async () => {
    expect((await request(app).post('/api/v1/auth/logout').set('Origin', ORIGIN)).status).toBe(204);
  });
});

describe('POST /auth/password', () => {
  it('changes the password, keeps this session and signs out every other session', async () => {
    const { email } = await createUser();
    const current = await signIn(app, email);
    const other = await signIn(app, email);

    const res = await request(app)
      .post('/api/v1/auth/password')
      .set('Authorization', `Bearer ${current.accessToken}`)
      .set('Cookie', current.cookie)
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: 'amber-lantern-quartz' });
    expect(res.status).toBe(204);

    expect((await refreshWith(current.cookie)).status).toBe(200);
    expect((await refreshWith(other.cookie)).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/auth/login').send({ email, password: DEFAULT_PASSWORD }))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/login')
          .send({ email, password: 'amber-lantern-quartz' })
      ).status,
    ).toBe(200);
  });

  it('rejects a wrong current password with a field error', async () => {
    const { email } = await createUser();
    const { accessToken } = await signIn(app, email);
    const res = await request(app)
      .post('/api/v1/auth/password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'not-my-password', newPassword: 'amber-lantern-quartz' });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { path: 'currentPassword', message: 'Current password is incorrect.' },
    ]);
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/v1/auth/password')
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: 'amber-lantern-quartz' });
    expect(res.status).toBe(401);
  });
});

describe('rate limiting', () => {
  it('limits login attempts to 5 per minute per IP and email, with the standard envelope', async () => {
    const limited = createApp({ rateLimitEnabled: true });
    const { email } = await createUser();
    for (let i = 0; i < 5; i += 1) {
      const res = await request(limited)
        .post('/api/v1/auth/login')
        .send({ email, password: 'wrong-password-1' });
      expect(res.status).toBe(401);
    }
    const blocked = await request(limited)
      .post('/api/v1/auth/login')
      .send({ email, password: DEFAULT_PASSWORD });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    // A different email from the same IP is a different bucket.
    const { email: other } = await createUser();
    expect(
      (
        await request(limited)
          .post('/api/v1/auth/login')
          .send({ email: other, password: DEFAULT_PASSWORD })
      ).status,
    ).toBe(200);
  });
});
