import type {
  becomeHostSchema,
  HostProfileDto,
  PublicHostDto,
  updateHostProfileSchema,
} from '@ev-share/shared';
import type { z } from 'zod';
import type { HostProfile } from '../../generated/prisma/client';
import { conflict, notFound, unauthenticated } from '../../lib/errors';
import { prisma } from '../../lib/prisma';

export function toHostProfileDto(row: HostProfile): HostProfileDto {
  return {
    userId: row.userId,
    displayName: row.displayName,
    bio: row.bio,
    verificationStatus: row.verificationStatus,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Adds the HOST role and creates the host profile. The caller's current access token still
 * carries the old roles: the client refreshes its session to pick up HOST (roles are
 * re-read from the database on every refresh).
 */
export async function becomeHost(
  userId: string,
  input: z.output<typeof becomeHostSchema>,
): Promise<HostProfileDto> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { name: true, roles: true, hostProfile: { select: { userId: true } } },
    });
    if (!user) throw unauthenticated();
    if (user.hostProfile) throw conflict('You are already a host.');

    const profile = await tx.hostProfile.create({
      data: { userId, displayName: input.displayName ?? user.name, bio: input.bio ?? null },
    });
    if (!user.roles.includes('HOST')) {
      await tx.user.update({ where: { id: userId }, data: { roles: { push: 'HOST' } } });
    }
    return toHostProfileDto(profile);
  });
}

export async function getMyHostProfile(userId: string): Promise<HostProfileDto> {
  const profile = await prisma.hostProfile.findUnique({ where: { userId } });
  if (!profile) throw notFound('You do not have a host profile yet.');
  return toHostProfileDto(profile);
}

export async function updateMyHostProfile(
  userId: string,
  input: z.output<typeof updateHostProfileSchema>,
): Promise<HostProfileDto> {
  await getMyHostProfile(userId);
  const profile = await prisma.hostProfile.update({
    where: { userId },
    data: { displayName: input.displayName, bio: input.bio },
  });
  return toHostProfileDto(profile);
}

/** Public host page. Suspended accounts are hidden. Review and reliability stats arrive later. */
export async function getPublicHost(id: string): Promise<PublicHostDto> {
  const profile = await prisma.hostProfile.findFirst({
    where: { userId: id, user: { status: 'ACTIVE' } },
  });
  if (!profile) throw notFound('Host not found');
  const activeChargerCount = await prisma.charger.count({
    where: { hostId: id, status: 'ACTIVE' },
  });
  return {
    id: profile.userId,
    displayName: profile.displayName,
    bio: profile.bio,
    verificationStatus: profile.verificationStatus,
    hostSince: profile.createdAt.toISOString(),
    activeChargerCount,
  };
}
