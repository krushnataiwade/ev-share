import express from 'express';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { signAccessToken } from '../../lib/tokens';
import { requireAuth, requireRole } from '../../middleware/auth';
import { errorHandler } from '../../middleware/errorHandler';
import { requestLogger } from '../../middleware/requestLogger';
import { createSignedInUser } from '../../../tests/helpers/auth';
import { resetDatabase } from '../../../tests/helpers/db';

const app = createApp();

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const nexon = {
  nickname: 'Nexon EV',
  make: 'Tata',
  model: 'Nexon EV LR',
  batteryCapacityKwh: 40.5,
  maxAcKw: 7.2,
  maxDcKw: 50,
  connectorTypes: ['TYPE_2', 'CCS2'],
};
const ather = {
  nickname: 'Ather 450X',
  batteryCapacityKwh: 2.9,
  maxAcKw: 0.7,
  connectorTypes: ['DOMESTIC_15A_SOCKET'],
};

const as = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('PATCH /users/me', () => {
  it('updates name and normalises the phone number', async () => {
    const { accessToken } = await createSignedInUser(app);
    const res = await request(app)
      .patch('/api/v1/users/me')
      .set(as(accessToken))
      .send({ name: '  Ravi Kumar ', phone: '+91 98765-43210' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: 'Ravi Kumar', phone: '+919876543210' });
  });

  it('can clear the phone number, and rejects invalid input', async () => {
    const { accessToken } = await createSignedInUser(app);
    await request(app).patch('/api/v1/users/me').set(as(accessToken)).send({ phone: '9876543210' });
    const cleared = await request(app)
      .patch('/api/v1/users/me')
      .set(as(accessToken))
      .send({ phone: null });
    expect(cleared.body.data.phone).toBeNull();

    const bad = await request(app)
      .patch('/api/v1/users/me')
      .set(as(accessToken))
      .send({ phone: '123' });
    expect(bad.status).toBe(400);
  });

  it('ignores attempts to change roles, email or status through the profile', async () => {
    const { accessToken, user } = await createSignedInUser(app);
    await request(app)
      .patch('/api/v1/users/me')
      .set(as(accessToken))
      .send({ name: 'Sneaky', roles: ['ADMIN'], email: 'x@y.in', status: 'ACTIVE' });
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.roles).toEqual(['USER']);
    expect(stored.email).toBe(user.email);
  });
});

describe('/users/me/vehicles', () => {
  it('creates vehicles; the first becomes the default, values come back as numbers', async () => {
    const { accessToken } = await createSignedInUser(app);
    const first = await request(app)
      .post('/api/v1/users/me/vehicles')
      .set(as(accessToken))
      .send(nexon);
    const second = await request(app)
      .post('/api/v1/users/me/vehicles')
      .set(as(accessToken))
      .send(ather);

    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ ...nexon, isDefault: true });
    expect(second.body.data).toMatchObject({ isDefault: false, make: null, maxDcKw: null });

    const list = await request(app).get('/api/v1/users/me/vehicles').set(as(accessToken));
    expect(list.body.data.map((v: { nickname: string }) => v.nickname)).toEqual([
      'Nexon EV',
      'Ather 450X',
    ]);
  });

  it('keeps exactly one default when another vehicle is made default', async () => {
    const { accessToken, user } = await createSignedInUser(app);
    await request(app).post('/api/v1/users/me/vehicles').set(as(accessToken)).send(nexon);
    const scooter = await request(app)
      .post('/api/v1/users/me/vehicles')
      .set(as(accessToken))
      .send(ather);

    const res = await request(app)
      .patch(`/api/v1/users/me/vehicles/${scooter.body.data.id}`)
      .set(as(accessToken))
      .send({ isDefault: true });
    expect(res.status).toBe(200);
    const defaults = await prisma.vehicle.findMany({ where: { userId: user.id, isDefault: true } });
    expect(defaults.map((v) => v.nickname)).toEqual(['Ather 450X']);
  });

  it('never leaves a user with vehicles but no default', async () => {
    const { accessToken, user } = await createSignedInUser(app);
    // The web form always sends isDefault; false must not stop the first vehicle being default.
    const first = await request(app)
      .post('/api/v1/users/me/vehicles')
      .set(as(accessToken))
      .send({ ...nexon, isDefault: false });
    expect(first.body.data.isDefault).toBe(true);

    const unset = await request(app)
      .patch(`/api/v1/users/me/vehicles/${first.body.data.id}`)
      .set(as(accessToken))
      .send({ isDefault: false, nickname: 'Renamed' });
    expect(unset.status).toBe(200);
    expect(unset.body.data).toMatchObject({ nickname: 'Renamed', isDefault: true });
    expect(await prisma.vehicle.count({ where: { userId: user.id, isDefault: true } })).toBe(1);
  });

  it('promotes another vehicle when the default one is deleted', async () => {
    const { accessToken } = await createSignedInUser(app);
    const car = await request(app)
      .post('/api/v1/users/me/vehicles')
      .set(as(accessToken))
      .send(nexon);
    await request(app).post('/api/v1/users/me/vehicles').set(as(accessToken)).send(ather);

    const del = await request(app)
      .delete(`/api/v1/users/me/vehicles/${car.body.data.id}`)
      .set(as(accessToken));
    expect(del.status).toBe(204);
    const list = await request(app).get('/api/v1/users/me/vehicles').set(as(accessToken));
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ nickname: 'Ather 450X', isDefault: true });
  });

  it("never exposes or changes another user's vehicle (404, not 403)", async () => {
    const owner = await createSignedInUser(app);
    const other = await createSignedInUser(app);
    const car = await request(app)
      .post('/api/v1/users/me/vehicles')
      .set(as(owner.accessToken))
      .send(nexon);
    const id = car.body.data.id as string;

    expect(
      (await request(app).get('/api/v1/users/me/vehicles').set(as(other.accessToken))).body.data,
    ).toEqual([]);
    const patch = await request(app)
      .patch(`/api/v1/users/me/vehicles/${id}`)
      .set(as(other.accessToken))
      .send({ nickname: 'Mine now' });
    const del = await request(app)
      .delete(`/api/v1/users/me/vehicles/${id}`)
      .set(as(other.accessToken));
    expect(patch.status).toBe(404);
    expect(del.status).toBe(404);
    expect((await prisma.vehicle.findUniqueOrThrow({ where: { id } })).nickname).toBe('Nexon EV');
  });

  it('clears optional text with a blank value and leaves omitted fields alone', async () => {
    const { accessToken } = await createSignedInUser(app);
    const car = await request(app)
      .post('/api/v1/users/me/vehicles')
      .set(as(accessToken))
      .send(nexon);
    const id = car.body.data.id as string;

    const cleared = await request(app)
      .patch(`/api/v1/users/me/vehicles/${id}`)
      .set(as(accessToken))
      .send({ make: '  ' });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data).toMatchObject({ make: null, model: nexon.model });
  });

  it('validates input and ids', async () => {
    const { accessToken } = await createSignedInUser(app);
    const bad = await request(app)
      .post('/api/v1/users/me/vehicles')
      .set(as(accessToken))
      .send({ ...nexon, batteryCapacityKwh: 900, connectorTypes: [] });
    expect(bad.status).toBe(400);
    const paths = (bad.body.error.details as { path: string }[]).map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['batteryCapacityKwh', 'connectorTypes']));

    const badId = await request(app)
      .delete('/api/v1/users/me/vehicles/not-a-uuid')
      .set(as(accessToken));
    expect(badId.status).toBe(400);
  });

  it('enforces the range rules in the database itself (defence in depth)', async () => {
    const { user } = await createSignedInUser(app);
    await expect(
      prisma.vehicle.create({
        data: {
          userId: user.id,
          nickname: 'Bad',
          batteryCapacityKwh: 999,
          maxAcKw: 7,
          connectorTypes: ['TYPE_2'],
        },
      }),
    ).rejects.toThrow();
    await prisma.vehicle.create({
      data: {
        userId: user.id,
        nickname: 'A',
        batteryCapacityKwh: 30,
        maxAcKw: 7,
        connectorTypes: ['TYPE_2'],
        isDefault: true,
      },
    });
    await expect(
      prisma.vehicle.create({
        data: {
          userId: user.id,
          nickname: 'B',
          batteryCapacityKwh: 30,
          maxAcKw: 7,
          connectorTypes: ['TYPE_2'],
          isDefault: true,
        },
      }),
    ).rejects.toThrow(); // partial unique index: one default per user
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/v1/users/me/vehicles')).status).toBe(401);
    expect((await request(app).patch('/api/v1/users/me').send({ name: 'X' })).status).toBe(401);
  });
});

describe('requireRole (authorization matrix)', () => {
  // A tiny app with one route per role requirement.
  const guarded = express();
  guarded.use(requestLogger);
  guarded.get(
    '/host',
    requireAuth,
    requireRole('HOST'),
    (_req, res) => void res.json({ ok: true }),
  );
  guarded.get(
    '/admin',
    requireAuth,
    requireRole('ADMIN'),
    (_req, res) => void res.json({ ok: true }),
  );
  guarded.get(
    '/host-or-admin',
    requireAuth,
    requireRole('HOST', 'ADMIN'),
    (_req, res) => void res.json({ ok: true }),
  );
  guarded.use(errorHandler);

  const matrix: {
    roles: ('USER' | 'HOST' | 'ADMIN')[];
    host: number;
    admin: number;
    either: number;
  }[] = [
    { roles: ['USER'], host: 403, admin: 403, either: 403 },
    { roles: ['USER', 'HOST'], host: 200, admin: 403, either: 200 },
    { roles: ['USER', 'ADMIN'], host: 403, admin: 200, either: 200 },
  ];

  for (const row of matrix) {
    it(`roles ${row.roles.join('+')}: host ${row.host}, admin ${row.admin}, host-or-admin ${row.either}`, async () => {
      const { token } = signAccessToken({
        userId: '00000000-0000-4000-8000-000000000001',
        roles: row.roles,
      });
      const get = (path: string) =>
        request(guarded).get(path).set('Authorization', `Bearer ${token}`);
      expect((await get('/host')).status).toBe(row.host);
      expect((await get('/admin')).status).toBe(row.admin);
      expect((await get('/host-or-admin')).status).toBe(row.either);
    });
  }

  it('anonymous requests get 401, not 403', async () => {
    expect((await request(guarded).get('/admin')).status).toBe(401);
  });
});
