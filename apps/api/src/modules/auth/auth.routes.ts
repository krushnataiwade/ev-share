import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import type { RateLimiters } from '../../middleware/rateLimit';
import * as controller from './auth.controller';
import { requireAllowedOrigin } from './auth.cookies';

export function authRouter(limiters: RateLimiters): Router {
  const router = Router();
  router.post('/auth/register', limiters.register, controller.register);
  router.post('/auth/login', limiters.login, controller.login);
  router.post('/auth/refresh', requireAllowedOrigin, controller.refresh);
  router.post('/auth/logout', requireAllowedOrigin, controller.logout);
  router.get('/auth/me', requireAuth, controller.me);
  router.post('/auth/password', requireAuth, controller.changePassword);
  return router;
}
