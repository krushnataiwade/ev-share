import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiStatus } from './ApiStatus';

function renderWithQuery() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApiStatus />
    </QueryClientProvider>,
  );
}

/** Builds the response only when fetch is called, so rejections are never left unhandled. */
function stubFetch(respond: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(respond));
}

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('ApiStatus', () => {
  it('shows a checking state while the request is in flight', () => {
    stubFetch(() => new Promise<Response>(() => {}));
    renderWithQuery();
    expect(screen.getByRole('status')).toHaveTextContent('Checking system status…');
  });

  it('shows API and database as connected when healthy', async () => {
    stubFetch(() =>
      json(200, { success: true, data: { status: 'ok', db: 'up', version: '0.1.0' } }),
    );
    renderWithQuery();
    expect(await screen.findByText('API online · database connected · v0.1.0')).toBeInTheDocument();
  });

  it('shows the database as unreachable when the API returns 503 with a degraded status', async () => {
    stubFetch(() =>
      json(503, {
        success: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'The database is unreachable.',
          details: { status: 'degraded', db: 'down', version: '0.1.0' },
        },
      }),
    );
    renderWithQuery();
    expect(await screen.findByText('API online · database unreachable')).toBeInTheDocument();
  });

  it('shows the API as unreachable on a network failure', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    renderWithQuery();
    expect(await screen.findByText('API unreachable')).toBeInTheDocument();
  });
});
