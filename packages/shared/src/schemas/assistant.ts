import { z } from 'zod';
import type { BookingMode, PricingModel } from '../constants/domain';
import { uuidSchema } from './common';

/**
 * ChargeMate, the chat assistant (TASKS Phase 6b). The browser keeps the conversation and sends
 * it with each message; the server accepts only plain user and assistant texts, never tool
 * calls or tool results, so a client cannot feed the model invented data.
 */
export const ASSISTANT_MAX_USER_TEXT = 1000;
export const ASSISTANT_MAX_REPLY_TEXT = 4000;
/** Older messages are dropped by the client; the model sees at most this many. */
export const ASSISTANT_MAX_HISTORY = 20;
/** Tool calls the model may make while answering one message. */
export const ASSISTANT_MAX_TOOL_CALLS = 5;
/** Messages per signed-in user per minute. */
export const ASSISTANT_MESSAGES_PER_MINUTE = 20;
/** A booking the assistant proposes must be confirmed within this time. */
export const BOOKING_PROPOSAL_TTL_MINUTES = 10;

const chatMessageSchema = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('user'),
    text: z
      .string({ error: 'Type a message' })
      .trim()
      .min(1, 'Type a message')
      .max(ASSISTANT_MAX_USER_TEXT, `Keep messages under ${ASSISTANT_MAX_USER_TEXT} characters`),
  }),
  z.object({
    role: z.literal('assistant'),
    text: z.string().trim().min(1).max(ASSISTANT_MAX_REPLY_TEXT),
  }),
]);
export type ChatMessage = z.output<typeof chatMessageSchema>;

/** `POST /assistant/chat`: the conversation so far, ending with the user's new message. */
export const assistantChatSchema = z.object({
  messages: z
    .array(chatMessageSchema)
    .min(1, 'Type a message')
    .max(ASSISTANT_MAX_HISTORY, `Send at most ${ASSISTANT_MAX_HISTORY} messages`)
    .refine((messages) => messages.at(-1)?.role === 'user', {
      error: 'The last message must be yours',
    }),
});
export type AssistantChatInput = z.input<typeof assistantChatSchema>;

/** `POST /assistant/confirm`: the user pressed Confirm on a proposal card. */
export const confirmProposalSchema = z.object({ proposalId: uuidSchema });

/** A booking the assistant suggests. Nothing is booked until the user confirms it. */
export interface BookingProposalDto {
  id: string;
  chargerId: string;
  chargerTitle: string;
  locality: string;
  startAt: string;
  endAt: string;
  /** "Mon, 21 Dec, 6:00 pm – 8:00 pm" in the charger's time zone. */
  timeLabel: string;
  vehicle: { id: string; nickname: string } | null;
  bookingMode: BookingMode;
  pricingModel: PricingModel;
  /** Paise per hour or per kWh. */
  unitPrice: number;
  /** Paise. Per hour: the booked time; per kWh: the most it could cost. */
  estimatedAmount: number;
  expiresAt: string;
}

export interface AssistantReplyDto {
  reply: string;
  /** Set when this answer proposes a booking; shown as a card with Confirm and Cancel. */
  proposal: BookingProposalDto | null;
}
