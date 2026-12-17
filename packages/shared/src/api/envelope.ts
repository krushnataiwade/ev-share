/**
 * The JSON envelope every API response uses (PROJECT_CONTEXT §7.1, ADR-17).
 * Shared so the web client and the API agree on the exact shape.
 */

export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'SLOT_UNAVAILABLE',
  'INVALID_STATE_TRANSITION',
  'BUSINESS_RULE_VIOLATION',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PageMeta;
}

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  details?: unknown;
  /** Correlates the response with server logs; quote it when reporting a problem. */
  requestId?: string;
}

export interface ApiFailure {
  success: false;
  error: ApiErrorBody;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

/** GET /api/v1/health payload. */
export interface HealthStatus {
  status: 'ok' | 'degraded';
  db: 'up' | 'down';
  version: string;
}
