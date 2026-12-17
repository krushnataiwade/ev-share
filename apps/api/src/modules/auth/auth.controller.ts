import { changePasswordSchema, loginSchema, registerSchema } from '@ev-share/shared';
import type { Request, Response } from 'express';
import { sendOk } from '../../lib/http';
import { getAuth } from '../../middleware/auth';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './auth.cookies';
import * as usersService from '../users/users.service';
import * as authService from './auth.service';
import type { IssuedSession } from './auth.service';

const meta = (req: Request): authService.ClientMeta => ({
  userAgent: req.get('user-agent') ?? undefined,
});

function sendSession(res: Response, issued: IssuedSession, status: number): void {
  setRefreshCookie(res, issued.refreshToken, issued.refreshTokenExpiresAt);
  sendOk(res, issued.session, status);
}

export async function register(req: Request, res: Response): Promise<void> {
  const input = registerSchema.parse(req.body);
  sendSession(res, await authService.register(input, meta(req)), 201);
}

export async function login(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  sendSession(res, await authService.login(input, meta(req)), 200);
}

export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    sendSession(res, await authService.refresh(readRefreshCookie(req), meta(req)), 200);
  } catch (error) {
    // A failed refresh always ends the browser session cleanly.
    clearRefreshCookie(res);
    throw error;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  await authService.logout(readRefreshCookie(req));
  clearRefreshCookie(res);
  res.status(204).end();
}

export async function me(req: Request, res: Response): Promise<void> {
  sendOk(res, await authService.getCurrentUser(getAuth(req).userId));
}

/**
 * Lives under /auth (not /users/me) on purpose: the refresh cookie is scoped to /api/v1/auth,
 * so only here can we tell which login is making the change and keep it signed in while every
 * other session is revoked.
 */
export async function changePassword(req: Request, res: Response): Promise<void> {
  const input = changePasswordSchema.parse(req.body);
  const keepFamilyId = await authService.findFamilyId(readRefreshCookie(req));
  await usersService.changePassword(getAuth(req).userId, input, keepFamilyId);
  res.status(204).end();
}
