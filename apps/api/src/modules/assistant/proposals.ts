import { randomUUID } from 'node:crypto';
import {
  BOOKING_PROPOSAL_TTL_MINUTES,
  type BookingProposalDto,
  createBookingSchema,
} from '@ev-share/shared';
import type { z } from 'zod';
import type { Clock } from '../../lib/clock';
import { prisma } from '../../lib/prisma';

export type BookingInput = z.output<typeof createBookingSchema>;

export interface StoredProposal {
  userId: string;
  input: BookingInput;
  dto: BookingProposalDto;
}

export interface ProposalStore {
  /** Keeps one proposal per user: a new one replaces the previous card. */
  put(
    userId: string,
    input: BookingInput,
    dto: Omit<BookingProposalDto, 'id' | 'expiresAt'>,
  ): Promise<BookingProposalDto>;
  /** The user's own, unexpired proposal, or null. */
  get(userId: string, id: string): Promise<StoredProposal | null>;
}

/**
 * Booking proposals made by ChargeMate, waiting for the user's Confirm. Stored in the database,
 * not in memory, so the Confirm works on whichever server instance receives it. Only the
 * Confirm button turns one into a booking, through the normal booking code with all its checks.
 */
export function createProposalStore(clock: Clock): ProposalStore {
  return {
    async put(userId, input, partial) {
      const now = clock.now();
      const id = randomUUID();
      const expiresAt = new Date(now.getTime() + BOOKING_PROPOSAL_TTL_MINUTES * 60_000);
      const dto: BookingProposalDto = { ...partial, id, expiresAt: expiresAt.toISOString() };
      await prisma.$transaction([
        // The user's previous card and anyone's expired ones.
        prisma.assistantProposal.deleteMany({
          where: { OR: [{ userId }, { expiresAt: { lte: now } }] },
        }),
        prisma.assistantProposal.create({
          data: {
            id,
            userId,
            input: JSON.parse(JSON.stringify(input)) as object,
            dto: { ...dto },
            expiresAt,
          },
        }),
      ]);
      return dto;
    },
    async get(userId, id) {
      const row = await prisma.assistantProposal.findFirst({
        where: { id, userId, expiresAt: { gt: clock.now() } },
      });
      if (!row) return null;
      return {
        userId,
        input: createBookingSchema.parse(row.input),
        dto: row.dto as unknown as BookingProposalDto,
      };
    },
  };
}
