import { ROLES, type Role } from '@ev-share/shared';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

const ISSUER = 'ev-share-api';
const AUDIENCE = 'ev-share-web';

export interface AccessClaims {
  userId: string;
  roles: Role[];
}

/** Signs a short-lived access token. Claims are only the user id and roles (PROJECT_CONTEXT §14). */
export function signAccessToken(claims: AccessClaims): { token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + env.ACCESS_TOKEN_TTL_MINUTES * 60_000);
  const token = jwt.sign({ roles: claims.roles }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: claims.userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
  });
  return { token, expiresAt };
}

/**
 * Verifies signature, algorithm (HS256 only: rejects "none" and algorithm-confusion tricks),
 * issuer, audience and expiry. Returns null for any invalid token.
 */
export function verifyAccessToken(token: string): AccessClaims | null {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof payload === 'string' || typeof payload.sub !== 'string') return null;
    const roles: unknown = payload.roles;
    if (!Array.isArray(roles) || !roles.every((role) => ROLES.includes(role as Role))) return null;
    return { userId: payload.sub, roles: roles as Role[] };
  } catch {
    return null;
  }
}
