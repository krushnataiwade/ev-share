import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  loginSchema,
  newPasswordSchema,
  registerSchema,
  updateProfileSchema,
} from './auth';

const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((issue) => issue.message) ?? [];

describe('newPasswordSchema', () => {
  it('accepts a long, uncommon password', () => {
    expect(newPasswordSchema.safeParse('violet-kettle-orbit').success).toBe(true);
  });

  it('rejects short passwords', () => {
    expect(messages(newPasswordSchema.safeParse('short1!'))).toContain(
      'Use at least 10 characters',
    );
  });

  it('rejects common passwords regardless of case', () => {
    expect(newPasswordSchema.safeParse('Password123').success).toBe(false);
    expect(newPasswordSchema.safeParse('QWERTYUIOP').success).toBe(false);
  });

  it('rejects passwords longer than bcrypt can use (72 bytes, counting multi-byte characters)', () => {
    expect(newPasswordSchema.safeParse('a'.repeat(72)).success).toBe(true);
    expect(newPasswordSchema.safeParse('a'.repeat(73)).success).toBe(false);
    // "₹" is 3 bytes in UTF-8: 25 × 3 = 75 bytes although only 25 characters.
    expect(newPasswordSchema.safeParse('₹'.repeat(25)).success).toBe(false);
  });
});

describe('registerSchema', () => {
  const valid = {
    name: ' Asha Rao ',
    email: '  Asha.Rao@Example.COM ',
    password: 'violet-kettle-orbit',
  };

  it('normalises name and email', () => {
    const result = registerSchema.parse(valid);
    expect(result).toEqual({
      name: 'Asha Rao',
      email: 'asha.rao@example.com',
      password: 'violet-kettle-orbit',
    });
  });

  it('rejects a password that contains the email name', () => {
    const result = registerSchema.safeParse({ ...valid, password: 'my-asha.rao-secret' });
    expect(messages(result)).toContain('Password must not contain your email name');
  });

  it('does not apply the email-name rule to very short email names', () => {
    const result = registerSchema.safeParse({
      ...valid,
      email: 'ab@x.in',
      password: 'abacus-violet-9',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an invalid email and a missing name', () => {
    const result = registerSchema.safeParse({ ...valid, email: 'not-an-email', name: '' });
    expect(messages(result)).toEqual(
      expect.arrayContaining(['Enter a valid email address', 'Name must be at least 2 characters']),
    );
  });
});

describe('loginSchema', () => {
  it('only requires a non-empty password (no policy on login)', () => {
    expect(loginSchema.safeParse({ email: 'a@b.in', password: 'x' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'a@b.in', password: '' }).success).toBe(false);
  });
});

describe('updateProfileSchema', () => {
  it('normalises phone numbers and allows clearing them', () => {
    expect(updateProfileSchema.parse({ phone: '+91 98765-43210' })).toEqual({
      phone: '+919876543210',
    });
    expect(updateProfileSchema.parse({ phone: null })).toEqual({ phone: null });
  });

  it('rejects an invalid phone number and an empty update', () => {
    expect(updateProfileSchema.safeParse({ phone: '12345' }).success).toBe(false);
    expect(messages(updateProfileSchema.safeParse({}))).toContain('Nothing to update');
  });
});

describe('changePasswordSchema', () => {
  it('requires the new password to differ from the current one', () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: 'violet-kettle-orbit',
      newPassword: 'violet-kettle-orbit',
    });
    expect(messages(result)).toContain('The new password must be different from the current one');
  });
});
