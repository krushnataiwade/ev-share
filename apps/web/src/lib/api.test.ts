import { describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from './api';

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
