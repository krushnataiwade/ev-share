import { z } from 'zod';

/** Trims and lower-cases before validating, so "  A@B.com " and "a@b.com" are the same account. */
export const emailSchema = z
  .string({ error: 'Enter your email address' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address' }).max(254, 'Email is too long'));

export const uuidSchema = z.uuid({ error: 'Invalid id' });

/** Route params of the form `/:id`. */
export const idParamsSchema = z.object({ id: uuidSchema });

/**
 * Optional free text, trimmed. A blank string or null means "no value" (null, which clears
 * the column on update); leaving the field out means "unchanged".
 */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

/** One decimal place, matching the database columns (Decimal(x,1)). */
export const oneDecimal = (label: string, min: number, max: number) =>
  z
    .number({ error: `Enter the ${label}` })
    .min(min, `${label[0]?.toUpperCase()}${label.slice(1)} must be at least ${min}`)
    .max(max, `${label[0]?.toUpperCase()}${label.slice(1)} must be at most ${max}`)
    .refine((value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-9, {
      error: 'Use at most one decimal place',
    });
