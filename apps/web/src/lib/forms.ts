import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { fieldErrors } from './api';

/**
 * Copies server-side field errors onto a form. Returns true if at least one was applied,
 * so the caller can skip the generic error banner.
 */
export function applyServerFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  let applied = false;
  for (const { path, message } of fieldErrors(error)) {
    if ((fields as readonly string[]).includes(path)) {
      setError(path as Path<T>, { type: 'server', message });
      applied = true;
    }
  }
  return applied;
}

const isBlank = (value: unknown) => value === '' || value === null || value === undefined;

/** Number input → number; empty → undefined, so "required" errors read naturally. */
export const toNumber = (value: unknown) => (isBlank(value) ? undefined : Number(value));

/** Optional number input → number; empty → null, which clears the value on the server. */
export const toNumberOrNull = (value: unknown) => (isBlank(value) ? null : Number(value));
