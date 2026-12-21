import { z } from 'zod';
import type { Role, UserStatus } from '../constants/domain';
import { emailSchema } from './common';

export const PASSWORD_MIN_LENGTH = 10;
/** bcrypt ignores everything after 72 bytes, so longer passwords would be silently truncated. */
export const PASSWORD_MAX_BYTES = 72;

/**
 * A short list of passwords that meet the length rule but are still trivially guessable
 * (PROJECT_CONTEXT §14). Compared case-insensitively.
 */
const COMMON_PASSWORDS = new Set([
  '0123456789',
  '1111111111',
  '1234567890',
  '12345678910',
  '1234567890a',
  '1q2w3e4r5t',
  '9876543210',
  'abc1234567',
  'abcdefghij',
  'administrator',
  'evshare123',
  'iloveyou12',
  'india12345',
  'letmein123',
  'passw0rd123',
  'password12',
  'password123',
  'password1234',
  'password@123',
  'qwerty1234',
  'qwerty123456',
  'qwertyuiop',
  'welcome123',
  'welcome@123',
]);

const utf8Bytes = (value: string) => new TextEncoder().encode(value).length;

/** Policy for new passwords (registration and password change). */
export const newPasswordSchema = z
  .string({ error: 'Enter a password' })
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine((value) => utf8Bytes(value) <= PASSWORD_MAX_BYTES, {
    error: 'Password is too long (maximum 72 bytes)',
  })
  .refine((value) => !COMMON_PASSWORDS.has(value.toLowerCase()), {
    error: 'This password is too common. Choose something less guessable.',
  });

export const registerSchema = z
  .object({
    name: z
      .string({ error: 'Enter your name' })
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name is too long'),
    email: emailSchema,
    password: newPasswordSchema,
  })
  .refine(
    (data) => {
      const localPart = data.email.split('@')[0] ?? '';
      // Only meaningful for names long enough to be guessable (e.g. 'a@x.com' would block everything).
      return localPart.length < 4 || !data.password.toLowerCase().includes(localPart);
    },
    {
      error: 'Password must not contain your email name',
      path: ['password'],
    },
  );
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  // No policy checks on login: only that something was entered.
  password: z.string({ error: 'Enter your password' }).min(1, 'Enter your password').max(200),
});
export type LoginInput = z.input<typeof loginSchema>;

/** Indian or international mobile number; spaces and hyphens are ignored. */
const phoneSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{10,14}$/, 'Enter a valid phone number, e.g. +91 98765 43210'));

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
    /** `null` removes the phone number. */
    phone: phoneSchema.nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.phone !== undefined, {
    error: 'Nothing to update',
  });
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(200),
    newPassword: newPasswordSchema,
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    error: 'The new password must be different from the current one',
    path: ['newPassword'],
  });
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

/** `DELETE /users/me`: the password confirms it is really the account owner. */
export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Enter your password to confirm').max(200),
});
export type DeleteAccountInput = z.input<typeof deleteAccountSchema>;

/** The user as the API returns it. Never includes the password hash. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  roles: Role[];
  status: UserStatus;
  createdAt: string;
}

/** Returned by register, login and refresh. The refresh token travels only in an httpOnly cookie. */
export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  /** ISO timestamp; the client refreshes shortly before this. */
  accessTokenExpiresAt: string;
}
