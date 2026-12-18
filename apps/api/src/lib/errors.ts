import type { ErrorCode } from '@ev-share/shared';

/**
 * An expected, client-facing error. Services throw these; the error handler turns them
 * into the standard error envelope. Anything else becomes a generic 500.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** A validation error tied to one field, in the same `details` shape as Zod errors. */
export const fieldError = (path: string, message: string) =>
  new AppError(400, 'VALIDATION_ERROR', message, [{ path, message }]);

export const unauthenticated = (message = 'Please sign in to continue.') =>
  new AppError(401, 'UNAUTHENTICATED', message);

export const forbidden = (message = 'You do not have permission to do this.') =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (message = 'Resource not found') => new AppError(404, 'NOT_FOUND', message);

export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);

export const serviceUnavailable = (message: string, details?: unknown) =>
  new AppError(503, 'SERVICE_UNAVAILABLE', message, details);

/** The request is valid but breaks a business rule (e.g. publishing without availability). */
export const businessRule = (message: string, details?: unknown) =>
  new AppError(422, 'BUSINESS_RULE_VIOLATION', message, details);

/** The resource is not in a state that allows this action (e.g. publishing an active charger). */
export const invalidTransition = (message: string) =>
  new AppError(409, 'INVALID_STATE_TRANSITION', message);

/** The time is taken (another booking or a host block). */
export const slotUnavailable = (message: string) => new AppError(409, 'SLOT_UNAVAILABLE', message);

/** Several field problems at once, in the same `details` shape as Zod errors. */
export const fieldErrors = (message: string, problems: { path: string; message: string }[]) =>
  new AppError(400, 'VALIDATION_ERROR', message, problems);
