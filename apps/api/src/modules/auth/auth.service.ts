import { randomUUID } from 'node:crypto';
import type { AuthSession, AuthUser } from '@ev-share/shared';
import type { loginSchema, registerSchema } from '@ev-share/shared';
import type { z } from 'zod';
import { env } from '../../config/env';
import { Prisma } from '../../generated/prisma/client';
import { randomToken, sha256 } from '../../lib/crypto';
import { conflict, forbidden, unauthenticated } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { hashPassword, TIMING_DUMMY_HASH, verifyPassword } from '../../lib/password';
import { prisma } from '../../lib/prisma';
import { signAccessToken } from '../../lib/tokens';
import { PUBLIC_USER_SELECT, toAuthUser } from '../users/user.mapper';

type Tx = Prisma.TransactionClient;

export interface ClientMeta {
  userAgent?: string;
}

/** A session plus the raw refresh token, which the controller puts into the httpOnly cookie. */
export interface IssuedSession {
  session: AuthSession;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

const INVALID_CREDENTIALS = 'Incorrect email or password.';
const SESSION_EXPIRED = 'Your session has ended. Please sign in again.';
const ACCOUNT_SUSPENDED = 'This account is suspended. Please contact support.';

/** Creates a refresh-token row (in `familyId`) and an access token for the user. */
async function issueSession(
  db: Tx,
  user: AuthUser,
  familyId: string,
  meta: ClientMeta,
): Promise<IssuedSession & { refreshTokenId: string }> {
  const refreshToken = randomToken();
  const refreshTokenExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  const row = await db.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      familyId,
      expiresAt: refreshTokenExpiresAt,
      userAgent: meta.userAgent?.slice(0, 255) ?? null,
    },
    select: { id: true },
  });
  const access = signAccessToken({ userId: user.id, roles: user.roles });
  return {
    refreshTokenId: row.id,
    refreshToken,
    refreshTokenExpiresAt,
    session: {
      user,
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
    },
  };
}

/** Revokes every still-valid token of one login (one family). */
function revokeFamily(db: Tx, familyId: string) {
  return db.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function register(
  input: z.output<typeof registerSchema>,
  meta: ClientMeta,
): Promise<IssuedSession> {
  const passwordHash = await hashPassword(input.password);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: input.email, name: input.name, passwordHash, lastLoginAt: new Date() },
        select: PUBLIC_USER_SELECT,
      });
      return issueSession(tx, toAuthUser(user), randomUUID(), meta);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw conflict('An account with this email already exists. Try signing in instead.');
    }
    throw error;
  }
}

export async function login(
  input: z.output<typeof loginSchema>,
  meta: ClientMeta,
): Promise<IssuedSession> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { ...PUBLIC_USER_SELECT, passwordHash: true },
  });
  // Always run bcrypt, even for unknown emails, so timing does not reveal which emails exist.
  const passwordOk = await verifyPassword(input.password, user?.passwordHash ?? TIMING_DUMMY_HASH);
  if (!user || !passwordOk) {
    logger.info({ event: 'auth.login_failed' }, 'Login failed');
    throw unauthenticated(INVALID_CREDENTIALS);
  }
  // Only revealed after a correct password, so it does not help account enumeration.
  if (user.status !== 'ACTIVE') throw forbidden(ACCOUNT_SUSPENDED);

  const { passwordHash: _hash, ...publicUser } = user;
  return prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return issueSession(tx, toAuthUser(publicUser), randomUUID(), meta);
  });
}

/**
 * Rotates a refresh token: the presented token is revoked and replaced by a new one in the
 * same family. Presenting an already-revoked token means it was copied (stolen) or replayed,
 * so the whole family is revoked and both parties must sign in again.
 * Roles and status are re-read from the database here, so changes apply within one access-token lifetime.
 */
export async function refresh(
  rawToken: string | undefined,
  meta: ClientMeta,
): Promise<IssuedSession> {
  if (!rawToken) throw unauthenticated(SESSION_EXPIRED);

  const current = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(rawToken) },
    select: {
      id: true,
      familyId: true,
      revokedAt: true,
      expiresAt: true,
      user: { select: PUBLIC_USER_SELECT },
    },
  });
  if (!current) throw unauthenticated(SESSION_EXPIRED);

  if (current.revokedAt) {
    await revokeFamily(prisma, current.familyId);
    logger.warn(
      { event: 'auth.refresh_token_reuse', userId: current.user.id, familyId: current.familyId },
      'Revoked refresh token was reused; session family revoked',
    );
    throw unauthenticated(SESSION_EXPIRED);
  }
  if (current.expiresAt <= new Date()) throw unauthenticated(SESSION_EXPIRED);
  if (current.user.status !== 'ACTIVE') {
    await revokeFamily(prisma, current.familyId);
    throw forbidden(ACCOUNT_SUSPENDED);
  }

  return prisma.$transaction(async (tx) => {
    const next = await issueSession(tx, toAuthUser(current.user), current.familyId, meta);
    // Conditional update: if a concurrent request already rotated this token, nothing matches
    // and the whole transaction (including the new token) is rolled back.
    const rotated = await tx.refreshToken.updateMany({
      where: { id: current.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedById: next.refreshTokenId },
    });
    if (rotated.count !== 1) throw unauthenticated(SESSION_EXPIRED);
    return next;
  });
}

/** Ends the login the token belongs to. Unknown or missing tokens are ignored. */
export async function logout(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const token = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(rawToken) },
    select: { familyId: true },
  });
  if (token) await revokeFamily(prisma, token.familyId);
}

/** Looks up the family of a raw refresh token (used to keep the current login on password change). */
export async function findFamilyId(rawToken: string | undefined): Promise<string | undefined> {
  if (!rawToken) return undefined;
  const token = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(rawToken) },
    select: { familyId: true },
  });
  return token?.familyId;
}

export async function getCurrentUser(userId: string): Promise<AuthUser> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: PUBLIC_USER_SELECT });
  if (!user) throw unauthenticated();
  return toAuthUser(user);
}
