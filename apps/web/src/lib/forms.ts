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
  const known = fields as readonly string[];
  for (const { path, message } of fieldErrors(error)) {
    // "connectorTypes.0" belongs to the "connectorTypes" field.
    const field = known.includes(path) ? path : path.split('.')[0];
    if (field && known.includes(field)) {
      setError(field as Path<T>, { type: 'server', message });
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
