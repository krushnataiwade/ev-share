import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { env } from '../../config/env';
import { forbidden } from '../../lib/errors';

export const REFRESH_COOKIE = 'evs_rt';

/** httpOnly (not readable by page scripts), scoped to the auth routes only (ADR-06). */
function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
  };
}

export function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(REFRESH_COOKIE, token, { ...cookieOptions(), expires: expiresAt });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

export function readRefreshCookie(req: Request): string | undefined {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * CSRF defence for endpoints authenticated by the cookie (refresh, logout): a browser always
 * sends `Origin` on these POSTs, so a foreign origin is rejected. Requests without an
 * Origin header (non-browser clients) cannot carry a victim's cookie cross-site anyway.
 */
export const requireAllowedOrigin: RequestHandler = (req, _res, next) => {
  const origin = req.headers.origin;
  next(origin && !env.WEB_ORIGIN.includes(origin) ? forbidden('Origin not allowed.') : undefined);
};
