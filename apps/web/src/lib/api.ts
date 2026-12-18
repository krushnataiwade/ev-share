import type { ApiErrorBody, ApiResponse, AuthSession, ErrorCode, PageMeta } from '@ev-share/shared';
import { useAuthStore } from '@/stores/auth';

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

/** API origin: same origin in development (Vite proxy), VITE_API_URL in production. */
const API_ORIGIN = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const API_BASE = `${API_ORIGIN}/api/v1`;

/** A file URL from the API: absolute (cloud storage) or a path on the API (local storage). */
export const assetUrl = (url: string) => (url.startsWith('/') ? `${API_ORIGIN}${url}` : url);

function isEnvelope(value: unknown): value is ApiResponse<unknown> {
  return typeof value === 'object' && value !== null && 'success' in value;
}

export interface RequestOptions extends RequestInit {
  /** Send the in-memory access token (default true). */
  auth?: boolean;
}

/** A success response: its data, and paging details for lists. */
export interface Page<T> {
  data: T;
  meta?: PageMeta;
}

async function send<T>(path: string, init: RequestOptions): Promise<Page<T>> {
  const { auth = true, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set('Accept', 'application/json');
  // FormData sets its own multipart Content-Type (with the boundary).
  if (rest.body !== undefined && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = useAuthStore.getState().accessToken;
  if (auth && token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...rest, headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the EV Share server.');
  }
  if (response.status === 204) return { data: undefined as T };

  const body: unknown = await response.json().catch(() => undefined);
  if (isEnvelope(body)) {
    if (body.success) return { data: body.data as T, meta: body.meta };
    const { code, message, details, requestId } = body.error;
    throw new ApiError(response.status, code, message, { details, requestId });
  }
  throw new ApiError(response.status, 'BAD_RESPONSE', 'The server sent an unexpected response.');
}

let refreshInFlight: Promise<AuthSession | null> | null = null;

/**
 * Exchanges the httpOnly refresh cookie for a new session. Concurrent callers share one
 * request: two parallel refreshes would present the same token twice, which the server
 * (correctly) treats as token theft and answers by revoking the session.
 */
export function refreshSession(): Promise<AuthSession | null> {
  refreshInFlight ??= send<AuthSession>('/auth/refresh', { method: 'POST', auth: false })
    .then(({ data: session }) => {
      useAuthStore.getState().setSession(session);
      return session;
    })
    .catch(() => {
      useAuthStore.getState().clear();
      return null;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

/**
 * Calls the EV Share API and unwraps the `{ success, data | error }` envelope.
 * If an authenticated call fails with 401 (expired access token), the session is refreshed
 * once and the call retried. Rejects with an {@link ApiError} for every kind of failure.
 */
export async function apiRequest<T>(path: string, init: RequestOptions = {}): Promise<T> {
  return (await call<T>(path, init)).data;
}

/** Like {@link apiRequest}, also returning the paging details of a list response. */
export function apiPage<T>(path: string, init: RequestOptions = {}): Promise<Page<T>> {
  return call<T>(path, init);
}

async function call<T>(path: string, init: RequestOptions): Promise<Page<T>> {
  const hadToken = (init.auth ?? true) && useAuthStore.getState().accessToken !== null;
  try {
    return await send<T>(path, init);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || !hadToken) throw error;
    const session = await refreshSession();
    if (!session) throw error;
    return send<T>(path, init);
  }
}

/** Field errors from a VALIDATION_ERROR response, as `{ path, message }` pairs. */
export function fieldErrors(error: unknown): { path: string; message: string }[] {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return [];
  if (!Array.isArray(error.details)) return [];
  return error.details.filter(
    (d): d is { path: string; message: string } =>
      typeof d === 'object' &&
      d !== null &&
      typeof d.path === 'string' &&
      typeof d.message === 'string',
  );
}
