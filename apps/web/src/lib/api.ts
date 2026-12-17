import type { ApiErrorBody, ApiResponse, ErrorCode } from '@ev-share/shared';

/** Client-only code for when the server could not be reached or replied with something unexpected. */
export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR' | 'BAD_RESPONSE';

/** A failed API call, carrying the server's error envelope when there was one. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(
    status: number,
    code: ClientErrorCode,
    message: string,
    extra: Partial<ApiErrorBody> = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = extra.details;
    this.requestId = extra.requestId;
  }
}

/** API base: same origin in development (Vite proxy), VITE_API_URL in production. */
const API_BASE = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api/v1`;

function isEnvelope(value: unknown): value is ApiResponse<unknown> {
  return typeof value === 'object' && value !== null && 'success' in value;
}

/**
 * Calls the EV Share API and unwraps the `{ success, data | error }` envelope.
 * Resolves with `data`; rejects with an {@link ApiError} for every kind of failure.
 */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the EV Share server.');
  }

  const body: unknown = await response.json().catch(() => undefined);

  if (isEnvelope(body)) {
    if (body.success) return body.data as T;
    const { code, message, details, requestId } = body.error;
    throw new ApiError(response.status, code, message, { details, requestId });
  }
  throw new ApiError(response.status, 'BAD_RESPONSE', 'The server sent an unexpected response.');
}
