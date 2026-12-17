import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createRateLimiters } from './middleware/rateLimit';
import { requestLogger } from './middleware/requestLogger';
import { authRouter } from './modules/auth/auth.routes';
import { chargersRouter } from './modules/chargers/chargers.routes';
import { healthRouter } from './modules/health/health.routes';
import { hostsRouter } from './modules/hosts/hosts.routes';
import { usersRouter } from './modules/users/users.routes';

export interface AppDependencies {
  /** Resolves if the database answers. Injected so tests can simulate an outage. */
  pingDatabase?: () => Promise<unknown>;
  /** Overrides RATE_LIMIT_ENABLED (tests switch limits on only where they test them). */
  rateLimitEnabled?: boolean;
}

/**
 * Builds the Express app without listening on a port, so tests can drive it with
 * Supertest. `server.ts` is the only place that calls `listen`.
 */
export function createApp({
  pingDatabase = () => prisma.$queryRaw`SELECT 1`,
  rateLimitEnabled = env.RATE_LIMIT_ENABLED,
}: AppDependencies = {}): Express {
  const app = express();
  const limiters = createRateLimiters(rateLimitEnabled);

  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(healthRouter(pingDatabase));
  api.use(limiters.global);
  api.use(authRouter(limiters));
  api.use(usersRouter());
  api.use(hostsRouter());
  api.use(chargersRouter());
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
