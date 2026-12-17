import { pino } from 'pino';
import { env } from '../config/env';

/** Application logger. Pretty output in development, JSON lines elsewhere. */
export const logger = pino({
  level: env.LOG_LEVEL,
  // Never write credentials to the logs.
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    censor: '[redacted]',
  },
  ...(env.NODE_ENV === 'development'
    ? {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
        },
      }
    : {}),
});
