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
