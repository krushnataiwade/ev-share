import { createApp } from './app';
import { env } from './config/env';
import { systemClock } from './lib/clock';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { startBookingSweeper } from './modules/bookings/sweeper';

const app = createApp();
const stopSweeper = startBookingSweeper(systemClock);

const server = app.listen(env.PORT, (error?: Error) => {
  if (error) {
    logger.fatal({ err: error }, 'API failed to start');
    process.exit(1);
  }
  logger.info(`EV Share API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

/** Stop accepting requests, let in-flight ones finish, then close the DB pool. */
function shutdown(signal: NodeJS.Signals): void {
  logger.info(`${signal} received, shutting down`);
  stopSweeper();
  server.close(() => {
    prisma
      .$disconnect()
      .catch((err: unknown) => logger.error({ err }, 'Error while disconnecting Prisma'))
      .finally(() => process.exit(0));
  });
  // Do not hang forever on a stuck connection.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
