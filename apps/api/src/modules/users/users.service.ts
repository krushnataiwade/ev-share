import type { AuthUser } from '@ev-share/shared';
import type { changePasswordSchema, updateProfileSchema } from '@ev-share/shared';
import type { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { businessRule, fieldError, unauthenticated } from '../../lib/errors';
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

/**
 * Deletes an account by removing personal data (PROJECT_CONTEXT §14, DPDP). Bookings, reviews and
 * reports stay for the other side's records, but under "Deleted user" with no contact details.
 * Refused while a booking is still open, so no driver or host is left waiting.
 */
export async function deleteAccount(userId: string, password: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true, roles: true },
  });
  if (!user) throw unauthenticated();
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw fieldError('password', 'Password is incorrect.');
  }
  const open = await prisma.booking.count({
    where: {
      status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
      OR: [{ userId }, { charger: { hostId: userId } }],
    },
  });
  if (open > 0) {
    throw businessRule(
      `You have ${open} open booking${open === 1 ? '' : 's'} (as a driver or a host). Cancel or finish ${open === 1 ? 'it' : 'them'} first, then delete your account.`,
    );
  }

  // A random password nobody knows: the account can never be signed in to again.
  const passwordHash = await hashPassword(randomBytes(32).toString('hex'));
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        name: 'Deleted user',
        email: `deleted-${userId}@deleted.invalid`,
        phone: null,
        passwordHash,
        status: 'SUSPENDED',
      },
    });
    await tx.refreshToken.deleteMany({ where: { userId } });
    await tx.vehicle.deleteMany({ where: { userId } });
    await tx.favorite.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.assistantProposal.deleteMany({ where: { userId } });
    await tx.hostProfile.updateMany({
      where: { userId },
      data: { displayName: 'Former host', bio: null },
    });
    // A home address and its electricity use (Load Guard) are personal data: keep only the
    // public approximate point.
    await tx.$executeRaw`
      UPDATE "Charger"
      SET "addressLine" = 'Removed', "postalCode" = '', "accessInstructions" = NULL,
          "latitude" = "approxLatitude", "longitude" = "approxLongitude",
          "sanctionedLoadKw" = NULL, "homePeakKw" = NULL,
          "busyStartMinute" = NULL, "busyEndMinute" = NULL,
          "status" = CASE WHEN "status" = 'SUSPENDED' THEN "status" ELSE 'INACTIVE' END,
          "updatedAt" = now()
      WHERE "hostId" = ${userId}::uuid`;
  });
}
