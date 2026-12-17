import type { ChargerDto, CreateChargerInput } from '@ev-share/shared';
import type { Express } from 'express';
import request from 'supertest';
import { prisma } from '../../src/lib/prisma';
import { createSignedInUser } from './auth';

export const as = (token: string) => ({ Authorization: `Bearer ${token}` });

/** A realistic home charger in Pune. */
export const homeCharger = {
  title: 'Covered parking spot, Type 2',
  description: 'A 7.4 kW wallbox in a covered society parking, easy access from the gate.',
  addressLine: 'B-204, Green Meadows, Baner Road',
  locality: 'Baner',
  city: 'Pune',
  state: 'Maharashtra',
  postalCode: '411045',
  latitude: 18.559,
  longitude: 73.7868,
  chargerType: 'AC',
  powerKw: 7.4,
  connectorTypes: ['TYPE_2'],
  pricingModel: 'PER_HOUR',
  priceAmount: 9000,
  accessInstructions: 'Ask the guard for bay 14; the socket key is with him.',
} satisfies CreateChargerInput;

export const eveningsSchedule = [1, 2, 3, 4, 5].map((dayOfWeek) => ({
  dayOfWeek,
  startMinute: 18 * 60,
  endMinute: 22 * 60,
}));

/** A signed-in user who already has the HOST role and a host profile. */
export async function createHost(app: Express, name = 'Meera Host') {
  const signed = await createSignedInUser(app, ['USER', 'HOST']);
  await prisma.user.update({ where: { id: signed.user.id }, data: { name } });
  await prisma.hostProfile.create({ data: { userId: signed.user.id, displayName: name } });
  return signed;
}

/** Creates a charger through the API as the given host (DRAFT unless `publish`). */
export async function createCharger(
  app: Express,
  token: string,
  {
    publish = false,
    overrides = {},
  }: { publish?: boolean; overrides?: Partial<CreateChargerInput> } = {},
): Promise<ChargerDto> {
  const created = await request(app)
    .post('/api/v1/chargers')
    .set(as(token))
    .send({ ...homeCharger, ...overrides });
  if (created.status !== 201) throw new Error(`createCharger: ${JSON.stringify(created.body)}`);
  const charger = created.body.data as ChargerDto;
  if (!publish) return charger;
  await request(app)
    .put(`/api/v1/chargers/${charger.id}/availability-rules`)
    .set(as(token))
    .send({ rules: eveningsSchedule });
  const published = await request(app)
    .post(`/api/v1/chargers/${charger.id}/publish`)
    .set(as(token));
  return published.body.data as ChargerDto;
}
