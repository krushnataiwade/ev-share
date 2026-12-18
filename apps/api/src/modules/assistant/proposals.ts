import { randomUUID } from 'node:crypto';
import {
  BOOKING_PROPOSAL_TTL_MINUTES,
  type BookingProposalDto,
  type createBookingSchema,
} from '@ev-share/shared';
import type { z } from 'zod';
import type { Clock } from '../../lib/clock';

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
  ): BookingProposalDto;
  /** The user's own, unexpired proposal, or null. */
  get(userId: string, id: string): StoredProposal | null;
}

/**
 * Booking proposals made by ChargeMate, waiting for the user's Confirm. Kept in memory: they
 * live for minutes, and only the Confirm button turns one into a booking (through the normal
 * booking code, with all its checks). One API instance only; a shared store would be needed
 * to run several.
 */
export function createProposalStore(clock: Clock): ProposalStore {
  const byId = new Map<string, StoredProposal & { expiresAt: number }>();
  const latestByUser = new Map<string, string>();

  const prune = () => {
    const now = clock.now().getTime();
    for (const [id, proposal] of byId) {
      if (proposal.expiresAt <= now) {
        byId.delete(id);
        if (latestByUser.get(proposal.userId) === id) latestByUser.delete(proposal.userId);
      }
    }
  };

  return {
    put(userId, input, partial) {
      prune();
      const previous = latestByUser.get(userId);
      if (previous) byId.delete(previous);
      const id = randomUUID();
      const expiresAt = clock.now().getTime() + BOOKING_PROPOSAL_TTL_MINUTES * 60_000;
      const dto: BookingProposalDto = {
        ...partial,
        id,
        expiresAt: new Date(expiresAt).toISOString(),
      };
      byId.set(id, { userId, input, dto, expiresAt });
      latestByUser.set(userId, id);
      return dto;
    },
    get(userId, id) {
      prune();
      const proposal = byId.get(id);
      return proposal && proposal.userId === userId ? proposal : null;
    },
  };
}
