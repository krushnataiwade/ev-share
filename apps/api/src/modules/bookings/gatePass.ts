import { createHmac, timingSafeEqual } from 'node:crypto';
import { checkInWindow, type GatePassDto, type GatePassStatus } from '@ev-share/shared';
import { env } from '../../config/env';
import type { Clock } from '../../lib/clock';
import { notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { policyOf } from './policy';

/*
 * Society gate pass: a link the driver or host shares with the guard at the gate. It needs
 * no sign-in, so it is signed instead: the signature is an HMAC of the booking id with a
 * server secret, so nobody can guess a pass for another booking and nothing is stored.
 * Cancelling the booking makes the same link show "Not valid".
 */

const SIGNATURE_LENGTH = 22; // 132 bits of the HMAC, base64url

export function gatePassSignature(bookingId: string): string {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`gate-pass:${bookingId}`)
    .digest('base64url')
    .slice(0, SIGNATURE_LENGTH);
}

export const gatePassPath = (bookingId: string) =>
  `/gate/${bookingId}/${gatePassSignature(bookingId)}`;

function isGenuine(bookingId: string, signature: string): boolean {
  const expected = Buffer.from(gatePassSignature(bookingId));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';

/** The public pass: what a guard needs to let the driver in, and nothing more. */
export async function getGatePass(
  bookingId: string,
  signature: string,
  clock: Clock,
): Promise<GatePassDto> {
  const missing = () => notFound('This gate pass does not exist. Ask the driver for a new link.');
  if (!isGenuine(bookingId, signature)) throw missing();
  const row = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      status: true,
      startAt: true,
      endAt: true,
      policySnapshot: true,
      user: { select: { name: true } },
      vehicle: { select: { nickname: true, make: true, model: true, registrationNumber: true } },
      charger: {
        select: {
          title: true,
          locality: true,
          city: true,
          timezone: true,
          host: { select: { name: true, hostProfile: { select: { displayName: true } } } },
        },
      },
    },
  });
  if (!row) throw missing();

  const now = clock.now();
  const validFrom = checkInWindow(row.startAt, policyOf(row.policySnapshot)).opensAt;
  let status: GatePassStatus = 'NOT_VALID';
  if (row.status === 'COMPLETED') status = 'EXPIRED';
  else if (row.status === 'CONFIRMED' || row.status === 'CHECKED_IN') {
    if (now >= row.endAt) status = 'EXPIRED';
    else if (now < validFrom) status = 'UPCOMING';
    else status = 'VALID_NOW';
  }

  const { vehicle, charger } = row;
  const makeModel = [vehicle?.make, vehicle?.model].filter(Boolean).join(' ');
  return {
    status,
    chargerTitle: charger.title,
    locality: charger.locality,
    city: charger.city,
    hostName: charger.host.hostProfile?.displayName ?? firstName(charger.host.name),
    driverFirstName: firstName(row.user.name),
    vehicle: vehicle ? makeModel || vehicle.nickname : null,
    registrationNumber: vehicle?.registrationNumber ?? null,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    validFrom: validFrom.toISOString(),
    validUntil: row.endAt.toISOString(),
    timezone: charger.timezone,
  };
}
