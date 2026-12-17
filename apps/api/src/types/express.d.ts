import type { AccessClaims } from '../lib/tokens';

declare global {
  namespace Express {
    interface Request {
      /** Set by `requireAuth` from a verified access token. */
      auth?: AccessClaims;
    }
  }
}

export {};
