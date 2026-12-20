import { assistantChatSchema, confirmProposalSchema } from '@ev-share/shared';
import { type Request, type RequestHandler, type Response, Router } from 'express';
import type { Clock } from '../../lib/clock';
import { AppError, notFound, serviceUnavailable, unauthenticated } from '../../lib/errors';
import { sendOk } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { getAuth, requireAuth } from '../../middleware/auth';
import { createBooking } from '../bookings/bookings.service';
import type { Geocoder } from '../geocode/geocoder';
import { runAssistant } from './agent';
import { createProposalStore } from './proposals';
import { type ChatModel, ModelUnavailableError } from './provider';

export interface AssistantDependencies {
  /** Null when no API key is configured: the assistant then answers 503. */
  model: ChatModel | null;
  geocoder: Geocoder;
  clock: Clock;
  /** 20 messages per user per minute (keyed by user id, so it runs after requireAuth). */
  limiter: RequestHandler;
}

/** ChargeMate (TASKS Phase 6b): signed-in users only. */
export function assistantRouter({
  model,
  geocoder,
  clock,
  limiter,
}: AssistantDependencies): Router {
  const router = Router();
  const proposals = createProposalStore(clock);

  router.post('/assistant/chat', requireAuth, limiter, async (req: Request, res: Response) => {
    const { messages } = assistantChatSchema.parse(req.body);
    if (!model) throw serviceUnavailable('ChargeMate is not set up on this server yet.');
    const viewer = getAuth(req);
    const user = await prisma.user.findUnique({
      where: { id: viewer.userId },
      select: { name: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') throw unauthenticated();
    try {
      const answer = await runAssistant({
        model,
        user: { name: user.name, roles: viewer.roles },
        messages,
        tools: { viewer, clock, geocoder, proposals },
      });
      sendOk(res, answer);
    } catch (err) {
      if (err instanceof ModelUnavailableError) {
        throw new AppError(
          503,
          'SERVICE_UNAVAILABLE',
          err.busy
            ? 'ChargeMate is busy right now. Please try again in a minute.'
            : 'ChargeMate is not available right now. You can still use the app as usual.',
        );
      }
      throw err;
    }
  });

  /**
   * The user pressed Confirm. Only here does a proposal become a booking, through the normal
   * booking code (all checks run again). The proposal id is the Idempotency-Key, so a repeated
   * Confirm returns the same booking.
   */
  router.post('/assistant/confirm', requireAuth, async (req: Request, res: Response) => {
    const { proposalId } = confirmProposalSchema.parse(req.body);
    const viewer = getAuth(req);
    const proposal = await proposals.get(viewer.userId, proposalId);
    if (!proposal) {
      throw notFound('This suggestion has expired or is not yours. Ask ChargeMate again.');
    }
    const result = await createBooking(viewer, proposal.input, `assistant-${proposalId}`, clock);
    sendOk(res, result.booking, result.created ? 201 : 200);
  });

  return router;
}
