import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { createSignedInUser, createUser } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

const app = createApp();

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe('becoming a host', () => {
  it('creates the profile, adds the HOST role, and the role arrives with the next refresh', async () => {
    const { user, accessToken, cookie } = await createSignedInUser(app);
    await prisma.user.update({ where: { id: user.id }, data: { name: 'Ravi Kulkarni' } });

    const res = await request(app).post('/api/v1/hosts/me').set(as(accessToken)).send({});
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      userId: user.id,
      displayName: 'Ravi Kulkarni',
      bio: null,
      verificationStatus: 'UNVERIFIED',
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).roles).toEqual([
      'USER',
      'HOST',
    ]);

    // The old access token still says USER only.
    expect((await request(app).get('/api/v1/hosts/me').set(as(accessToken))).status).toBe(403);
    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', cookie);
    expect(refreshed.body.data.user.roles).toEqual(['USER', 'HOST']);
    const mine = await request(app)
      .get('/api/v1/hosts/me')
      .set(as(refreshed.body.data.accessToken as string));
    expect(mine.status).toBe(200);
  });

  it('accepts a custom display name and bio, and refuses a second profile', async () => {
    const { accessToken } = await createSignedInUser(app);
    const first = await request(app)
      .post('/api/v1/hosts/me')
      .set(as(accessToken))
      .send({ displayName: 'Meera’s Garage', bio: 'Covered parking near Baner.' });
    expect(first.body.data).toMatchObject({
      displayName: 'Meera’s Garage',
      bio: 'Covered parking near Baner.',
    });
    const second = await request(app).post('/api/v1/hosts/me').set(as(accessToken)).send({});
    expect(second.status).toBe(409);
  });

  it('requires sign-in', async () => {
    expect((await request(app).post('/api/v1/hosts/me').send({})).status).toBe(401);
  });
});

describe('host profile', () => {
  it('lets a host update the profile; plain users are refused', async () => {
    const host = await createHost(app);
    const res = await request(app)
      .patch('/api/v1/hosts/me')
      .set(as(host.accessToken))
      .send({ bio: '  Two chargers in Baner.  ' });
    expect(res.status).toBe(200);
    expect(res.body.data.bio).toBe('Two chargers in Baner.');

    const user = await createSignedInUser(app);
    expect(
      (await request(app).patch('/api/v1/hosts/me').set(as(user.accessToken)).send({ bio: 'x' }))
        .status,
    ).toBe(403);
    expect(
      (await request(app).patch('/api/v1/hosts/me').set(as(host.accessToken)).send({})).status,
    ).toBe(400);
  });

  it('shows a public host page that counts only published chargers', async () => {
    const host = await createHost(app, 'Meera Host');
    await createCharger(app, host.accessToken, { publish: true });
    await createCharger(app, host.accessToken); // draft

    const res = await request(app).get(`/api/v1/hosts/${host.user.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      id: host.user.id,
      displayName: 'Meera Host',
      bio: null,
      verificationStatus: 'UNVERIFIED',
      hostSince: expect.any(String),
      activeChargerCount: 1,
    });
    expect(JSON.stringify(res.body)).not.toContain(host.email);
  });

  it('hides suspended hosts and users who are not hosts', async () => {
    const host = await createHost(app);
    await prisma.user.update({ where: { id: host.user.id }, data: { status: 'SUSPENDED' } });
    const { user } = await createUser();
    expect((await request(app).get(`/api/v1/hosts/${host.user.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/hosts/${user.id}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/hosts/not-a-uuid')).status).toBe(400);
  });

  it('lists the host’s own chargers, drafts included, and nobody else’s', async () => {
    const host = await createHost(app);
    const other = await createHost(app, 'Other Host');
    await createCharger(app, host.accessToken, { publish: true });
    await createCharger(app, host.accessToken);
    await createCharger(app, other.accessToken, { publish: true });

    const res = await request(app).get('/api/v1/hosts/me/chargers').set(as(host.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { status: string }) => c.status).sort()).toEqual([
      'ACTIVE',
      'DRAFT',
    ]);
    expect(res.body.data.every((c: { privateDetails: unknown }) => c.privateDetails !== null)).toBe(
      true,
    );
  });
});
