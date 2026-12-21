import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  type BookingDto,
  type BookingPassDto,
  CHECK_IN_CODE_LENGTH,
  type checkInSchema,
  checkInWindow,
  formatInstant,
  MAX_CHECK_IN_ATTEMPTS,
  type startSessionSchema,
} from '@ev-share/shared';
import type { z } from 'zod';
import type { Clock } from '../../lib/clock';
import { businessRule, fieldError, forbidden, invalidTransition } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import type { Viewer } from '../chargers/chargers.service';
import { endActiveSession, startSession, stopSession } from '../sessions/sessions.service';
import { type BookingRow, noticeContext, toBookingDto } from './booking.mapper';
import { loadForViewer, reload } from './bookings.service';
import { statusConflict, transition } from './lifecycle';
import { notices } from './notices';
import { policyOf } from './policy';

/*
 * QR check-in (PROJECT_CONTEXT §8.4). The driver opens a pass inside the check-in window and
 * gets a random token (in the QR link) and a 6-digit code (to read out). Only their SHA-256
 * hashes are stored; a check-in by the driver or the host consumes them. The real protection
 * is authentication + taking part in the booking + the time window; the pass shows that the
 * two met (when the host checks in) and stops casual guessing (wrong codes are limited).
 */

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const tokenHash = (token: string) => sha256(`token:${token}`);
const codeHash = (bookingId: string, code: string) => sha256(`code:${bookingId}:${code}`);

function sameHash(stored: string, candidate: string): boolean {
  const a = Buffer.from(stored);
  const b = Buffer.from(candidate);
  return a.length === b.length && timingSafeEqual(a, b);
}

const TOO_MANY = 'Too many wrong codes. Ask the driver to open a new pass.';

/** Throws unless `now` is inside the booking's check-in window; returns when it closes. */
function assertCheckInWindow(row: BookingRow, now: Date): Date {
  const { opensAt, closesAt } = checkInWindow(row.startAt, policyOf(row.policySnapshot));
  if (now < opensAt) {
    throw businessRule(`Check-in opens at ${formatInstant(opensAt, row.charger.timezone)}.`);
  }
  if (now > closesAt) throw businessRule('Check-in has closed for this booking.');
  return closesAt;
}

/** `POST /bookings/:id/pass`: a new pass for the driver; any earlier pass stops working. */
export async function issuePass(id: string, viewer: Viewer, clock: Clock): Promise<BookingPassDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  if (role !== 'DRIVER') throw forbidden('Only the driver can open the check-in pass.');
  if (row.status !== 'CONFIRMED') throw statusConflict(row.status);
  const closesAt = assertCheckInWindow(row, clock.now());

  const token = randomBytes(16).toString('base64url');
  const code = randomInt(0, 10 ** CHECK_IN_CODE_LENGTH)
    .toString()
    .padStart(CHECK_IN_CODE_LENGTH, '0');
  const { count } = await prisma.booking.updateMany({
    where: { id, status: 'CONFIRMED' },
    data: {
      checkInTokenHash: tokenHash(token),
      checkInCodeHash: codeHash(id, code),
      checkInAttempts: 0,
    },
  });
  if (count === 0) throw invalidTransition('This booking changed meanwhile. Reload and try again.');
  return { bookingId: id, token, code, expiresAt: closesAt.toISOString() };
}

/** Counts a wrong code; at the limit the pass stops working. Always throws. */
async function rejectWrongCode(row: BookingRow): Promise<never> {
  const { checkInAttempts } = await prisma.booking.update({
    where: { id: row.id },
    data: { checkInAttempts: { increment: 1 } },
    select: { checkInAttempts: true },
  });
  const left = MAX_CHECK_IN_ATTEMPTS - checkInAttempts;
  if (left > 0)
    throw fieldError('code', `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.`);
  await prisma.booking.updateMany({
    where: { id: row.id, checkInCodeHash: row.checkInCodeHash },
    data: { checkInTokenHash: null, checkInCodeHash: null },
  });
  throw businessRule(TOO_MANY);
}

/** `POST /bookings/:id/check-in`: CONFIRMED → CHECKED_IN, by the driver or the host. */
export async function checkIn(
  id: string,
  viewer: Viewer,
  input: z.output<typeof checkInSchema>,
  clock: Clock,
): Promise<BookingDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  if (role === 'ADMIN') throw forbidden('Only the driver or the host can check in.');
  if (row.status !== 'CONFIRMED') throw statusConflict(row.status);
  const now = clock.now();
  assertCheckInWindow(row, now);

  if (!row.checkInTokenHash || !row.checkInCodeHash) {
    throw businessRule(
      row.checkInAttempts >= MAX_CHECK_IN_ATTEMPTS
        ? TOO_MANY
        : 'There is no check-in pass yet. The driver opens it on their booking page.',
    );
  }
  if (input.token !== undefined) {
    if (!sameHash(row.checkInTokenHash, tokenHash(input.token))) {
      throw businessRule('This pass is no longer valid. Ask the driver to open the pass again.');
    }
  } else if (!sameHash(row.checkInCodeHash, codeHash(id, input.code ?? ''))) {
    await rejectWrongCode(row);
  }

  await transition({
    booking: row,
    to: 'CHECKED_IN',
    actor: { type: role === 'DRIVER' ? 'USER' : 'HOST', id: viewer.userId },
    // The status condition makes the pass single use; the hashes are cleared as well.
    data: { checkedInAt: now, checkInTokenHash: null, checkInCodeHash: null },
    notify: notices.checkedIn(noticeContext(row), role),
  });
  return toBookingDto(await reload(id), role, now);
}

/** `POST /bookings/:id/check-out`: CHECKED_IN → COMPLETED; a running session stops. */
export async function checkOut(id: string, viewer: Viewer, clock: Clock): Promise<BookingDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  if (role === 'ADMIN') throw forbidden('Only the driver or the host can check out.');
  if (row.status !== 'CHECKED_IN') {
    if (row.status === 'CONFIRMED') throw invalidTransition('Check in first.');
    throw statusConflict(row.status);
  }
  const now = clock.now();
  await transition({
    booking: row,
    to: 'COMPLETED',
    actor: { type: role === 'DRIVER' ? 'USER' : 'HOST', id: viewer.userId },
    data: { completedAt: now },
    notify: notices.checkedOut(noticeContext(row), role),
    after: (tx) => endActiveSession(tx, row, now, 'CHECKED_OUT'),
  });
  return toBookingDto(await reload(id), role, now);
}

/**
 * `POST /bookings/:id/report-access-failure`: the driver could not use the charger (gate
 * locked, nobody home, charger broken). The booking is cancelled with reason ACCESS_FAILURE,
 * which counts against the charger's reliability (Phase 8), not the driver's.
 */
export async function reportAccessFailure(
  id: string,
  viewer: Viewer,
  note: string,
  clock: Clock,
): Promise<BookingDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  if (role !== 'DRIVER') throw forbidden('Only the driver can report this.');
  if (row.status !== 'CONFIRMED') throw statusConflict(row.status);
  const now = clock.now();
  assertCheckInWindow(row, now);
  await transition({
    booking: row,
    to: 'CANCELLED',
    actor: { type: 'USER', id: viewer.userId },
    note,
    data: {
      cancelledAt: now,
      cancelledBy: 'USER',
      cancellationReason: 'ACCESS_FAILURE',
      cancellationNote: note,
      isLateCancellation: false,
      checkInTokenHash: null,
      checkInCodeHash: null,
    },
    notify: notices.accessFailure(noticeContext(row, note)),
    // Also a report for the admins: repeated access failures matter for reliability (Phase 8).
    after: async (tx) => {
      await tx.report.create({
        data: {
          reporterId: viewer.userId,
          chargerId: row.charger.id,
          bookingId: row.id,
          category: 'NOT_ACCESSIBLE_ON_ARRIVAL',
          description: note,
        },
      });
    },
  });
  return toBookingDto(await reload(id), role, now);
}

/** `POST /bookings/:id/session`: start the simulated charging session. */
export async function startCharging(
  id: string,
  viewer: Viewer,
  input: z.output<typeof startSessionSchema>,
  clock: Clock,
): Promise<BookingDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  await startSession(row, role, input, clock);
  return toBookingDto(await reload(id), role, clock.now());
}

/** `POST /bookings/:id/session/stop`. */
export async function stopCharging(id: string, viewer: Viewer, clock: Clock): Promise<BookingDto> {
  const { row, role } = await loadForViewer(id, viewer, clock);
  await stopSession(row, role, clock);
  return toBookingDto(await reload(id), role, clock.now());
}
