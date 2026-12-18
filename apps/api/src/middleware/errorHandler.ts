import type { ApiFailure, ErrorCode } from '@ev-share/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { isExclusionViolation, isUniqueViolation } from '../lib/dbErrors';
import { AppError, notFound } from '../lib/errors';

/** Unknown routes become a 404 in the standard envelope. */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(notFound(`Route ${req.method} ${req.path} does not exist`));
};

/** body-parser marks its own errors with a `type` field. */
function bodyParserErrorType(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'type' in err && typeof err.type === 'string') {
    return err.type;
  }
  return undefined;
}

/**
 * Turns any error into the standard error envelope. Internal details (stack traces,
 * database messages) are logged with the request id but never sent to the client.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  let status = 500;
  let code: ErrorCode = 'INTERNAL_ERROR';
  let message = 'Something went wrong on our side. Please try again.';
  let details: unknown;

  const parserError = bodyParserErrorType(err);

  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  } else if (err instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'The request is invalid.';
    details = err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
  } else if (parserError === 'entity.parse.failed') {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'The request body is not valid JSON.';
  } else if (parserError === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'The request body is too large.';
  } else if (isUniqueViolation(err)) {
    // A unique constraint caught a conflict a service did not anticipate (e.g. a race).
    status = 409;
    code = 'CONFLICT';
    message = 'This conflicts with existing data. Please refresh and try again.';
  } else if (isExclusionViolation(err)) {
    // Safety net: services map booking overlaps themselves, with a friendlier message.
    status = 409;
    code = 'SLOT_UNAVAILABLE';
    message = 'This time is no longer free. Please choose another slot.';
  }

  if (status >= 500) {
    req.log.error({ err }, 'Request failed');
  }

  const body: ApiFailure = {
    success: false,
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
      requestId: String(req.id),
    },
  };
  res.status(status).json(body);
};
