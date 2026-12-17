import { z } from 'zod';
import type { VerificationStatus } from '../constants/domain';
import { optionalText } from './common';

const displayName = z
  .string()
  .trim()
  .min(2, 'Display name must be at least 2 characters')
  .max(60, 'Display name is too long');

/** Becoming a host. The display name defaults to the account name. */
export const becomeHostSchema = z.object({
  displayName: displayName.optional(),
  bio: optionalText(500),
});
export type BecomeHostInput = z.input<typeof becomeHostSchema>;

export const updateHostProfileSchema = becomeHostSchema.refine(
  (data) => data.displayName !== undefined || data.bio !== undefined,
  { error: 'Nothing to update' },
);
export type UpdateHostProfileInput = z.input<typeof updateHostProfileSchema>;

/** The signed-in host's own profile. */
export interface HostProfileDto {
  userId: string;
  displayName: string;
  bio: string | null;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What anyone can see about a host. */
export interface PublicHostDto {
  id: string;
  displayName: string;
  bio: string | null;
  verificationStatus: VerificationStatus;
  hostSince: string;
  activeChargerCount: number;
}
