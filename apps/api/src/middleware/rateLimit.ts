import type { ApiFailure } from '@ev-share/shared';
import type { Request, RequestHandler, Response } from 'express';
import { ASSISTANT_MESSAGES_PER_MINUTE } from '@ev-share/shared';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

export interface RateLimiters {
  global: RequestHandler;
  /** Login: 5 per minute per IP + email (PROJECT_CONTEXT §14). */
  login: RequestHandler;
  /** Registration: 5 per minute per IP. */
  register: RequestHandler;
  /** Address search: 30 per minute per IP (it costs an upstream call when not cached). */
  geocode: RequestHandler;
  /** ChargeMate: 20 messages per minute per signed-in user (runs after requireAuth). */
  assistant: RequestHandler;
}

function sendRateLimited(req: Request, res: Response): void {
  const body: ApiFailure = {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please wait a moment and try again.',
      requestId: String(req.id),
    },
  };
  res.status(429).json(body);
}

const passThrough: RequestHandler = (_req, _res, next) => next();

/** Builds the limiters. Disabled limiters pass every request through (tests only). */
export function createRateLimiters(enabled: boolean): RateLimiters {
  if (!enabled) {
    return {
      global: passThrough,
      login: passThrough,
      register: passThrough,
      geocode: passThrough,
      assistant: passThrough,
    };
  }
  const common = {
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    handler: sendRateLimited,
  };
  const ip = (req: Request) => ipKeyGenerator(req.ip ?? 'unknown');

  return {
    global: rateLimit({ ...common, windowMs: 15 * 60_000, limit: 300 }),
    login: rateLimit({
      ...common,
      windowMs: 60_000,
      limit: 5,
      keyGenerator: (req) => {
        const email: unknown = req.body?.email;
        return `${ip(req)}:${typeof email === 'string' ? email.trim().toLowerCase() : ''}`;
      },
    }),
    register: rateLimit({ ...common, windowMs: 60_000, limit: 5, keyGenerator: ip }),
    geocode: rateLimit({ ...common, windowMs: 60_000, limit: 30, keyGenerator: ip }),
    assistant: rateLimit({
      ...common,
      windowMs: 60_000,
      limit: ASSISTANT_MESSAGES_PER_MINUTE,
      keyGenerator: (req) => `user:${req.auth?.userId ?? ip(req)}`,
    }),
  };
}
