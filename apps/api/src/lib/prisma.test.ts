import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '../../tests/helpers/db';
import { prisma } from './prisma';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe('database time', () => {
  it('stores instants exactly, whatever the server time zone', async () => {
    // Regression: with a server in Asia/Kolkata, instants were stored 5 h 30 min early.
    const sent = new Date('2030-01-01T10:30:00.000Z');
    const user = await prisma.user.create({
      data: { email: 'clock@example.in', name: 'Clock', passwordHash: 'x', lastLoginAt: sent },
    });

    const [row] = await prisma.$queryRaw<{ stored: string; zone: string }[]>`
      SELECT to_char("lastLoginAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') AS stored,
             current_setting('TimeZone') AS zone
      FROM "User" WHERE id = ${user.id}::uuid`;

    expect(row).toEqual({ stored: '2030-01-01T10:30:00', zone: 'UTC' });
    const back = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(back.lastLoginAt?.toISOString()).toBe(sent.toISOString());
  });
});
