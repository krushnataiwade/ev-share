import type { AuthUser } from '@ev-share/shared';
import type { changePasswordSchema, updateProfileSchema } from '@ev-share/shared';
import type { z } from 'zod';
import { fieldError, unauthenticated } from '../../lib/errors';
import { hashPassword, verifyPassword } from '../../lib/password';
import { prisma } from '../../lib/prisma';
import { PUBLIC_USER_SELECT, toAuthUser } from './user.mapper';

export async function updateProfile(
  userId: string,
  input: z.output<typeof updateProfileSchema>,
): Promise<AuthUser> {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { name: input.name, phone: input.phone },
    select: PUBLIC_USER_SELECT,
  });
  return toAuthUser(user);
}

/**
 * Changes the password and signs out every other session (all refresh-token families except
 * the one making this request), as required by PROJECT_CONTEXT §7.2.
 */
export async function changePassword(
  userId: string,
  input: z.output<typeof changePasswordSchema>,
  keepFamilyId: string | undefined,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw unauthenticated();
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw fieldError('currentPassword', 'Current password is incorrect.');
  }

  const passwordHash = await hashPassword(input.newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(keepFamilyId ? { familyId: { not: keepFamilyId } } : {}),
      },
      data: { revokedAt: new Date() },
    }),
  ]);
}
