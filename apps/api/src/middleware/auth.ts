import type { Role } from '@ev-share/shared';
import type { Request, RequestHandler } from 'express';
import { forbidden, unauthenticated } from '../lib/errors';
import { type AccessClaims, verifyAccessToken } from '../lib/tokens';

/** Requires `Authorization: Bearer <access token>`; sets `req.auth`. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : undefined;
  const claims = token ? verifyAccessToken(token) : null;
  if (!claims) {
    next(unauthenticated());
    return;
  }
  req.auth = claims;
  next();
};

/** Must come after `requireAuth`. Passes if the user has at least one of the roles. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    const userRoles = req.auth?.roles ?? [];
    next(roles.some((role) => userRoles.includes(role)) ? undefined : forbidden());
  };
}

/** The authenticated user of a request behind `requireAuth`. */
export function getAuth(req: Request): AccessClaims {
  if (!req.auth) throw unauthenticated();
  return req.auth;
}
