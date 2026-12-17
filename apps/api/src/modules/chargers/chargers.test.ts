import { haversineMeters } from '@ev-share/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { createSignedInUser } from '../../../tests/helpers/auth';
import {
  as,
  createCharger,
  createHost,
  eveningsSchedule,
  homeCharger,
} from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

const app = createApp();

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const exact = { latitude: homeCharger.latitude, longitude: homeCharger.longitude };

/** Every number anywhere in a JSON value, so coordinates are compared as values, not substrings. */
function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  if (Array.isArray(value)) return value.flatMap(numbersIn);
  if (value && typeof value === 'object') return Object.values(value).flatMap(numbersIn);
  return [];
}

describe('POST /chargers', () => {
  it('creates a DRAFT with platform defaults and an approximate public location', async () => {
    const host = await createHost(app);
    const res = await request(app)
      .post('/api/v1/chargers')
      .set(as(host.accessToken))
      .send(homeCharger);

    expect(res.status).toBe(201);
    const charger = res.body.data;
    expect(charger).toMatchObject({
      status: 'DRAFT',
      verificationStatus: 'UNVERIFIED',
      host: { id: host.user.id, displayName: 'Meera Host', verificationStatus: 'UNVERIFIED' },
      powerKw: 7.4,
      priceAmount: 9000,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      bookingMode: 'REQUEST',
      minBookingMinutes: 30,
      maxBookingMinutes: 480,
      amenities: [],
      availabilityRules: [],
      privateDetails: {
        addressLine: homeCharger.addressLine,
        postalCode: '411045',
        latitude: exact.latitude,
        longitude: exact.longitude,
        accessInstructions: homeCharger.accessInstructions,
      },
    });
    const offset = haversineMeters(exact, {
      latitude: charger.approxLatitude,
      longitude: charger.approxLongitude,
    });
    expect(offset).toBeGreaterThanOrEqual(99);
    expect(offset).toBeLessThanOrEqual(301);
  });

  it('is for hosts only', async () => {
    const user = await createSignedInUser(app);
    expect(
      (await request(app).post('/api/v1/chargers').set(as(user.accessToken)).send(homeCharger))
        .status,
    ).toBe(403);
    expect((await request(app).post('/api/v1/chargers').send(homeCharger)).status).toBe(401);
  });

  it('reports every invalid field with its path', async () => {
    const host = await createHost(app);
    const res = await request(app)
      .post('/api/v1/chargers')
      .set(as(host.accessToken))
      .send({ ...homeCharger, connectorTypes: ['CCS2'], postalCode: '12', priceAmount: -1 });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'connectorTypes.0',
      'postalCode',
      'priceAmount',
    ]);
  });

  it('ignores fields the host may not set (status, verification, location offset, owner)', async () => {
    const host = await createHost(app);
    const other = await createHost(app, 'Someone Else');
    const res = await request(app)
      .post('/api/v1/chargers')
      .set(as(host.accessToken))
      .send({
        ...homeCharger,
        status: 'ACTIVE',
        verificationStatus: 'VERIFIED',
        approxLatitude: exact.latitude,
        hostId: other.user.id,
        isDemo: true,
      });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: 'DRAFT',
      verificationStatus: 'UNVERIFIED',
      isDemo: false,
      host: { id: host.user.id },
    });
    expect(res.body.data.approxLatitude).not.toBe(exact.latitude);
  });
});

describe('GET /chargers/:id (visibility and privacy, ADR-12)', () => {
  it('hides drafts from everyone but the host and admins', async () => {
    const host = await createHost(app);
    const draft = await createCharger(app, host.accessToken);
    const stranger = await createSignedInUser(app);
    const admin = await createSignedInUser(app, ['USER', 'ADMIN']);

    expect((await request(app).get(`/api/v1/chargers/${draft.id}`)).status).toBe(404);
    expect(
      (await request(app).get(`/api/v1/chargers/${draft.id}`).set(as(stranger.accessToken))).status,
    ).toBe(404);
    const own = await request(app).get(`/api/v1/chargers/${draft.id}`).set(as(host.accessToken));
    expect(own.body.data.privateDetails).not.toBeNull();
    const asAdmin = await request(app)
      .get(`/api/v1/chargers/${draft.id}`)
      .set(as(admin.accessToken));
    expect(asAdmin.body.data.privateDetails).not.toBeNull();
  });

  it('shows a published charger publicly without any private detail', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });

    const res = await request(app).get(`/api/v1/chargers/${charger.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.privateDetails).toBeNull();
    const body = JSON.stringify(res.body);
    for (const secret of [homeCharger.addressLine, homeCharger.accessInstructions, host.email]) {
      expect(body).not.toContain(secret);
    }
    // Short and all digits: match the whole value, or a random id could contain it by chance.
    expect(body).not.toContain(JSON.stringify(homeCharger.postalCode));
    // The approximate point often shares leading digits with the exact one, so compare values.
    const numbers = numbersIn(res.body);
    expect(numbers).not.toContain(exact.latitude);
    expect(numbers).not.toContain(exact.longitude);
    expect(res.body.data.availabilityRules).toHaveLength(5);
  });

  it('answers 401 for a bad token instead of silently downgrading to the public view', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    const res = await request(app)
      .get(`/api/v1/chargers/${charger.id}`)
      .set(as('expired.or.forged'));
    expect(res.status).toBe(401);
  });

  it('answers 404 for unknown ids and 400 for malformed ones', async () => {
    expect(
      (await request(app).get('/api/v1/chargers/8d1f5a9e-0b6c-4f3e-9a51-6c2d7e8f9a0b')).status,
    ).toBe(404);
    expect((await request(app).get('/api/v1/chargers/abc')).status).toBe(400);
  });
});

describe('availability rules and publishing', () => {
  it('needs a weekly schedule before publishing, then goes live once', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken);
    const publish = () =>
      request(app).post(`/api/v1/chargers/${charger.id}/publish`).set(as(host.accessToken));

    const early = await publish();
    expect(early.status).toBe(422);
    expect(early.body.error.code).toBe('BUSINESS_RULE_VIOLATION');

    const rules = await request(app)
      .put(`/api/v1/chargers/${charger.id}/availability-rules`)
      .set(as(host.accessToken))
      .send({ rules: eveningsSchedule });
    expect(rules.status).toBe(200);
    expect(rules.body.data.availabilityRules).toHaveLength(5);

    const live = await publish();
    expect(live.status).toBe(200);
    expect(live.body.data.status).toBe('ACTIVE');
    expect(live.body.data.hostConfirmedAvailableAt).not.toBeNull();
    expect((await publish()).status).toBe(409);
  });

  it('replaces the whole schedule and validates overlaps', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken);
    const put = (rules: unknown) =>
      request(app)
        .put(`/api/v1/chargers/${charger.id}/availability-rules`)
        .set(as(host.accessToken))
        .send({ rules });

    await put(eveningsSchedule);
    const replaced = await put([{ dayOfWeek: 6, startMinute: 0, endMinute: 1440 }]);
    expect(replaced.body.data.availabilityRules).toEqual([
      { dayOfWeek: 6, startMinute: 0, endMinute: 1440 },
    ]);

    const overlapping = await put([
      { dayOfWeek: 6, startMinute: 600, endMinute: 720 },
      { dayOfWeek: 6, startMinute: 690, endMinute: 800 },
    ]);
    expect(overlapping.status).toBe(400);
    expect(await prisma.availabilityRule.count({ where: { chargerId: charger.id } })).toBe(1);
  });

  it('keeps at least one window on an active charger', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    const res = await request(app)
      .put(`/api/v1/chargers/${charger.id}/availability-rules`)
      .set(as(host.accessToken))
      .send({ rules: [] });
    expect(res.status).toBe(422);
  });

  it('deactivates (hidden from the public) and can be published again', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    const post = (action: string) =>
      request(app).post(`/api/v1/chargers/${charger.id}/${action}`).set(as(host.accessToken));

    expect((await post('deactivate')).body.data.status).toBe('INACTIVE');
    expect((await request(app).get(`/api/v1/chargers/${charger.id}`)).status).toBe(404);
    expect((await post('deactivate')).status).toBe(409);
    expect((await post('confirm-availability')).status).toBe(409);
    expect((await post('publish')).body.data.status).toBe('ACTIVE');
  });

  it('never publishes a charger suspended by an admin', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    await prisma.charger.update({ where: { id: charger.id }, data: { status: 'SUSPENDED' } });
    const res = await request(app)
      .post(`/api/v1/chargers/${charger.id}/publish`)
      .set(as(host.accessToken));
    expect(res.status).toBe(422);
  });

  it('records "still available" confirmations', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken, { publish: true });
    await prisma.charger.update({
      where: { id: charger.id },
      data: { hostConfirmedAvailableAt: new Date('2026-01-01T00:00:00Z') },
    });
    const res = await request(app)
      .post(`/api/v1/chargers/${charger.id}/confirm-availability`)
      .set(as(host.accessToken));
    expect(new Date(res.body.data.hostConfirmedAvailableAt).getTime()).toBeGreaterThan(
      Date.now() - 60_000,
    );
  });
});

describe('PATCH /chargers/:id', () => {
  it('updates fields and re-validates the merged charger', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken);
    const patch = (body: object) =>
      request(app).patch(`/api/v1/chargers/${charger.id}`).set(as(host.accessToken)).send(body);

    const price = await patch({ priceAmount: 7500, bookingMode: 'INSTANT', amenities: ['CCTV'] });
    expect(price.status).toBe(200);
    expect(price.body.data).toMatchObject({
      priceAmount: 7500,
      bookingMode: 'INSTANT',
      amenities: ['CCTV'],
    });

    // Switching to DC while keeping the AC-only Type 2 connector breaks a cross-field rule.
    const toDc = await patch({ chargerType: 'DC', powerKw: 30 });
    expect(toDc.status).toBe(400);
    expect(toDc.body.error.details).toEqual([
      { path: 'connectorTypes.0', message: 'Type 2 is not offered on DC chargers' },
    ]);
    expect((await patch({ chargerType: 'DC', powerKw: 30, connectorTypes: ['CCS2'] })).status).toBe(
      200,
    );

    // Clearing optional text.
    expect(
      (await patch({ accessInstructions: '' })).body.data.privateDetails.accessInstructions,
    ).toBe(null);
  });

  it('draws a new approximate location only when the exact location moves', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken);
    const patch = (body: object) =>
      request(app).patch(`/api/v1/chargers/${charger.id}`).set(as(host.accessToken)).send(body);

    const renamed = (await patch({ title: 'Renamed charger spot' })).body.data;
    expect([renamed.approxLatitude, renamed.approxLongitude]).toEqual([
      charger.approxLatitude,
      charger.approxLongitude,
    ]);

    const moved = (await patch({ latitude: 18.5204, longitude: 73.8567 })).body.data;
    const offset = haversineMeters(
      { latitude: 18.5204, longitude: 73.8567 },
      { latitude: moved.approxLatitude, longitude: moved.approxLongitude },
    );
    expect(offset).toBeGreaterThanOrEqual(99);
    expect(offset).toBeLessThanOrEqual(301);
  });

  it('enforces ownership: 404 for others’ drafts, 403 for others’ live chargers, admins may edit', async () => {
    const host = await createHost(app);
    const other = await createHost(app, 'Other Host');
    const admin = await createSignedInUser(app, ['USER', 'ADMIN']);
    const draft = await createCharger(app, host.accessToken);
    const live = await createCharger(app, host.accessToken, { publish: true });
    const patch = (id: string, token: string) =>
      request(app).patch(`/api/v1/chargers/${id}`).set(as(token)).send({ priceAmount: 1 });

    expect((await patch(draft.id, other.accessToken)).status).toBe(404);
    expect((await patch(live.id, other.accessToken)).status).toBe(403);
    expect(
      (await request(app).post(`/api/v1/chargers/${live.id}/deactivate`).set(as(other.accessToken)))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .put(`/api/v1/chargers/${draft.id}/availability-rules`)
          .set(as(other.accessToken))
          .send({ rules: eveningsSchedule })
      ).status,
    ).toBe(404);
    expect((await patch(live.id, admin.accessToken)).status).toBe(200);
    expect((await prisma.charger.findUniqueOrThrow({ where: { id: draft.id } })).priceAmount).toBe(
      homeCharger.priceAmount,
    );
  });
});

describe('database constraints (defence in depth)', () => {
  const row = (hostId: string) => ({
    ...homeCharger,
    hostId,
    approxLatitude: 18.56,
    approxLongitude: 73.787,
    connectorTypes: ['TYPE_2' as const],
    chargerType: 'AC' as const,
    pricingModel: 'PER_HOUR' as const,
  });

  it('rejects impossible charger values even when the API is bypassed', async () => {
    const host = await createHost(app);
    const id = host.user.id;
    await expect(prisma.charger.create({ data: { ...row(id), powerKw: 0 } })).rejects.toThrow();
    await expect(
      prisma.charger.create({ data: { ...row(id), priceAmount: -5 } }),
    ).rejects.toThrow();
    await expect(prisma.charger.create({ data: { ...row(id), latitude: 95 } })).rejects.toThrow();
    await expect(
      prisma.charger.create({ data: { ...row(id), connectorTypes: [] } }),
    ).rejects.toThrow();
    await expect(
      prisma.charger.create({
        data: { ...row(id), minBookingMinutes: 240, maxBookingMinutes: 60 },
      }),
    ).rejects.toThrow();
    expect(await prisma.charger.count()).toBe(0);
  });

  it('rejects overlapping availability windows for the same charger and day', async () => {
    const host = await createHost(app);
    const charger = await createCharger(app, host.accessToken);
    await prisma.availabilityRule.create({
      data: { chargerId: charger.id, dayOfWeek: 1, startMinute: 600, endMinute: 720 },
    });
    await expect(
      prisma.availabilityRule.create({
        data: { chargerId: charger.id, dayOfWeek: 1, startMinute: 660, endMinute: 780 },
      }),
    ).rejects.toThrow();
    // Touching windows and other days are fine.
    await prisma.availabilityRule.create({
      data: { chargerId: charger.id, dayOfWeek: 1, startMinute: 720, endMinute: 780 },
    });
    await prisma.availabilityRule.create({
      data: { chargerId: charger.id, dayOfWeek: 2, startMinute: 600, endMinute: 720 },
    });
    expect(await prisma.availabilityRule.count()).toBe(3);
  });
});
