import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { type Clock, systemClock } from './lib/clock';
import { prisma } from './lib/prisma';
import { localStorage } from './lib/storage';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createRateLimiters } from './middleware/rateLimit';
import { requestLogger } from './middleware/requestLogger';
import { assistantRouter } from './modules/assistant/assistant.routes';
import { trustRouter } from './modules/trust/trust.routes';
import { type ChatModel, createGeminiModel } from './modules/assistant/provider';
import { authRouter } from './modules/auth/auth.routes';
import { availabilityRouter } from './modules/availability/availability.routes';
import { bookingsRouter } from './modules/bookings/bookings.routes';
import { chargersRouter } from './modules/chargers/chargers.routes';
import { estimatesRouter } from './modules/estimates/estimates.routes';
import { createNominatimGeocoder, type Geocoder } from './modules/geocode/geocoder';
import { geocodeRouter } from './modules/geocode/geocode.routes';
import { healthRouter } from './modules/health/health.routes';
import { hostsRouter } from './modules/hosts/hosts.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { meterRouter } from './modules/meter/meter.routes';
import { createGeminiMeterReader, type MeterReader } from './modules/meter/meterReader';
import { searchRouter } from './modules/search/search.routes';
import { usersRouter } from './modules/users/users.routes';

export interface AppDependencies {
  /** Resolves if the database answers. Injected so tests can simulate an outage. */
  pingDatabase?: () => Promise<unknown>;
  /** Overrides RATE_LIMIT_ENABLED (tests switch limits on only where they test them). */
  rateLimitEnabled?: boolean;
  /** Address search provider. Tests pass a fake so they never call Nominatim. */
  geocoder?: Geocoder;
  /** The current time for booking rules. Tests pass a clock they can move. */
  clock?: Clock;
  /** ChargeMate's AI model; null without GEMINI_API_KEY. Tests pass a scripted fake. */
  assistantModel?: ChatModel | null;
  /** Reads energy-meter photos; null without GEMINI_API_KEY. Tests pass a fake. */
  meterReader?: MeterReader | null;
}

/**
 * Builds the Express app without listening on a port, so tests can drive it with
 * Supertest. `server.ts` is the only place that calls `listen`.
 */
export function createApp({
  pingDatabase = () => prisma.$queryRaw`SELECT 1`,
  rateLimitEnabled = env.RATE_LIMIT_ENABLED,
  geocoder = createNominatimGeocoder({
    userAgent: env.GEOCODER_USER_AGENT,
    baseUrl: env.GEOCODER_URL,
  }),
  clock = systemClock,
  assistantModel = env.GEMINI_API_KEY
    ? createGeminiModel({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL })
    : null,
  meterReader = env.GEMINI_API_KEY
    ? createGeminiMeterReader({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL })
    : null,
}: AppDependencies = {}): Express {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  const limiters = createRateLimiters(rateLimitEnabled);

  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(healthRouter(pingDatabase));
  // Locally stored photos (development; a CDN serves them once Cloudinary is in, ADR-15).
  // Names are random and never reused, so they can be cached for good. Cross-origin, because
  // the web app may be served from another site than the API in production.
  api.use(
    '/files',
    express.static(localStorage.root, {
      index: false,
      dotfiles: 'deny',
      immutable: true,
      maxAge: '365d',
      setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
    }),
  );
  api.use(limiters.global);
  api.use(authRouter(limiters));
  api.use(usersRouter());
  api.use(hostsRouter(clock));
  api.use(searchRouter(clock)); // before chargersRouter: /chargers/search is not a charger id
  api.use(chargersRouter());
  api.use(availabilityRouter(clock));
  api.use(trustRouter(clock));
  api.use(bookingsRouter(clock));
  api.use(meterRouter({ clock, reader: meterReader }));
  api.use(notificationsRouter());
  api.use(adminRouter(clock));
  api.use(estimatesRouter());
  api.use(geocodeRouter(geocoder, limiters.geocode));
  api.use(assistantRouter({ model: assistantModel, geocoder, clock, limiter: limiters.assistant }));
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
