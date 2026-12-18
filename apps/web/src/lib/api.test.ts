import { describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth';
import { fail, ok, testSession } from '@/test/fixtures';
import { ApiError, apiPage, apiRequest, assetUrl, fieldErrors } from './api';

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('apiRequest', () => {
  it('unwraps the data of a success envelope and sends cookies', async () => {
    const fetchMock = stubFetch(200, { success: true, data: { hello: 'world' } });

    await expect(apiRequest('/thing')).resolves.toEqual({ hello: 'world' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/thing');
    expect(init.credentials).toBe('include');
  });

  it('sets a JSON content type only when there is a body', async () => {
    const fetchMock = stubFetch(201, { success: true, data: null });
    await apiRequest('/thing', { method: 'POST', body: JSON.stringify({ a: 1 }) });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('returns the paging details of a list with apiPage', async () => {
    stubFetch(200, { success: true, data: [1, 2], meta: { page: 2, limit: 2, total: 5 } });
    await expect(apiPage('/things')).resolves.toEqual({
      data: [1, 2],
      meta: { page: 2, limit: 2, total: 5 },
    });
  });

  it('leaves the Content-Type of a file upload to the browser (multipart boundary)', async () => {
    const fetchMock = stubFetch(201, { success: true, data: null });
    const body = new FormData();
    body.append('images', new File(['x'], 'bay.jpg', { type: 'image/jpeg' }));
    await apiRequest('/thing', { method: 'POST', body });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.body).toBe(body);
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
  });

  it('turns an error envelope into an ApiError with code, details and request id', async () => {
    stubFetch(409, {
      success: false,
      error: { code: 'SLOT_UNAVAILABLE', message: 'Taken', details: [1], requestId: 'req-123' },
    });

    const error = await apiRequest('/bookings').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'SLOT_UNAVAILABLE',
      message: 'Taken',
      details: [1],
      requestId: 'req-123',
    });
  });

  it('reports a network failure as NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiRequest('/health')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('reports a non-envelope response (e.g. a proxy error page) as BAD_RESPONSE', async () => {
    stubFetch(502, '<html>Bad gateway</html>');
    await expect(apiRequest('/health')).rejects.toMatchObject({
      status: 502,
      code: 'BAD_RESPONSE',
    });
  });
});

describe('authenticated requests', () => {
  const authHeader = (call: unknown[] | undefined) =>
    new Headers((call?.[1] as RequestInit).headers).get('Authorization');

  it('sends the in-memory access token, except when auth is off', async () => {
    useAuthStore.getState().setSession(testSession('token-a'));
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(ok({})));
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/users/me/vehicles');
    await apiRequest('/auth/login', { method: 'POST', auth: false });

    expect(authHeader(fetchMock.mock.calls[0])).toBe('Bearer token-a');
    expect(authHeader(fetchMock.mock.calls[1])).toBeNull();
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    useAuthStore.getState().setSession(testSession('expired'));
    const fetchMock = vi.fn().mockImplementation((url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh')) return Promise.resolve(ok(testSession('fresh')));
      const token = new Headers(init.headers).get('Authorization');
      return Promise.resolve(
        token === 'Bearer fresh' ? ok(['vehicle']) : fail(401, 'UNAUTHENTICATED', 'Expired'),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/users/me/vehicles')).resolves.toEqual(['vehicle']);
    expect(useAuthStore.getState().accessToken).toBe('fresh');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shares one refresh between parallel 401s (two refreshes would look like token theft)', async () => {
    useAuthStore.getState().setSession(testSession('expired'));
    const fetchMock = vi.fn().mockImplementation((url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        return new Promise((resolve) => setTimeout(() => resolve(ok(testSession('fresh'))), 10));
      }
      const token = new Headers(init.headers).get('Authorization');
      return Promise.resolve(
        token === 'Bearer fresh' ? ok('done') : fail(401, 'UNAUTHENTICATED', 'Expired'),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await Promise.all([apiRequest('/a'), apiRequest('/b'), apiRequest('/c')]);
    const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
      (url as string).endsWith('/auth/refresh'),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it('signs out locally and rejects with the original error when the refresh fails', async () => {
    useAuthStore.getState().setSession(testSession('expired'));
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(() => Promise.resolve(fail(401, 'UNAUTHENTICATED', 'Session expired'))),
    );

    await expect(apiRequest('/users/me/vehicles')).rejects.toMatchObject({ status: 401 });
    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', accessToken: null });
  });

  it('does not try to refresh when no token was sent (e.g. a wrong password on login)', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(fail(401, 'UNAUTHENTICATED', 'Wrong')));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/auth/login', { method: 'POST', auth: false })).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('fieldErrors', () => {
  it('extracts { path, message } pairs from a validation error only', () => {
    const validation = new ApiError(400, 'VALIDATION_ERROR', 'Invalid', {
      details: [{ path: 'email', message: 'Taken' }, { nonsense: true }],
    });
    expect(fieldErrors(validation)).toEqual([{ path: 'email', message: 'Taken' }]);
    expect(fieldErrors(new ApiError(409, 'CONFLICT', 'x', { details: [] }))).toEqual([]);
    expect(fieldErrors(new Error('x'))).toEqual([]);
  });
});

describe('assetUrl', () => {
  it('keeps absolute URLs and resolves API paths against the API origin', () => {
    expect(assetUrl('https://res.cloudinary.com/x/photo.webp')).toBe(
      'https://res.cloudinary.com/x/photo.webp',
    );
    // VITE_API_URL is unset in tests: same origin, as in development.
    expect(assetUrl('/api/v1/files/chargers/a/b.webp')).toBe('/api/v1/files/chargers/a/b.webp');
  });
});
