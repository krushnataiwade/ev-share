import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ok, testSummary } from '@/test/fixtures';
import { FindChargersPage } from './FindChargersPage';

// Leaflet needs real layout; the map is checked in the browser.
vi.mock('../components/ResultsMap', () => ({ ResultsMap: () => <div data-testid="map" /> }));

const kwh = {
  ...testSummary,
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  title: 'DC fast charger at a cafe',
  locality: 'Aundh',
  distanceKm: 2.3,
  chargerType: 'DC' as const,
  powerKw: 30,
  connectorTypes: ['CCS2' as const],
  pricingModel: 'PER_KWH' as const,
  priceAmount: 1800,
  estimatedHourlyCostPaise: 54_000,
  bookingMode: 'INSTANT' as const,
};

function renderPage(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/find', element: <FindChargersPage /> },
      { path: '/chargers/:id', element: <h1>Charger page</h1> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, user: userEvent.setup() };
}

const searchUrls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls
    .map(([url]) => String(url))
    .filter((url) => url.startsWith('/api/v1/chargers/search'));

describe('FindChargersPage', () => {
  it('starts with a place search and city shortcuts, then searches around the city', async () => {
    const fetchMock = vi.fn(async () => ok([testSummary, kwh]));
    vi.stubGlobal('fetch', fetchMock);
    const { router, user } = renderPage('/find');

    expect(screen.getByRole('combobox', { name: 'Search near a place' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pune' }));

    expect(router.state.location.search).toBe('?lat=18.5204&lng=73.8567&place=Pune&sort=best');
    const results = await screen.findByRole('list');
    expect(within(results).getAllByRole('link')).toHaveLength(2);
    expect(searchUrls(fetchMock)[0]).toBe(
      '/api/v1/chargers/search?lat=18.5204&lng=73.8567&radiusKm=10&sort=best&preset=BALANCED&page=1&limit=20',
    );
  });

  it('shows each result with distance, price and an hourly comparison for per-kWh listings', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ok([testSummary, kwh])),
    );
    renderPage('/find?lat=18.559&lng=73.7868&place=Baner');

    const card = (await screen.findByText('DC fast charger at a cafe')).closest('a')!;
    expect(card).toHaveAttribute('href', `/chargers/${kwh.id}`);
    expect(card).toHaveTextContent('2.3 km');
    expect(card).toHaveTextContent('Aundh, Pune');
    expect(card).toHaveTextContent('DC 30 kW · CCS2');
    expect(card).toHaveTextContent('₹18 / kWh · about ₹540 per hour of charging');
    expect(card).toHaveTextContent('Instant booking');
    expect(screen.getByText(/use each listing's approximate area/)).toBeInTheDocument();
  });

  it('keeps filters in the address and searches again', async () => {
    const fetchMock = vi.fn(async () => ok([testSummary]));
    vi.stubGlobal('fetch', fetchMock);
    const { router, user } = renderPage('/find?lat=18.559&lng=73.7868&place=Baner&page=2');
    await screen.findByRole('list');

    await user.selectOptions(screen.getByLabelText('Connector'), 'CCS2');
    expect(router.state.location.search).toBe('?lat=18.559&lng=73.7868&place=Baner&connector=CCS2');
    await vi.waitFor(() =>
      expect(searchUrls(fetchMock).at(-1)).toContain(
        'connector=CCS2&sort=distance&preset=BALANCED&page=1',
      ),
    );
  });

  it('says so when nothing is found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: true, data: [], meta: { page: 1, limit: 20, total: 0 } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );
    renderPage('/find?lat=18.559&lng=73.7868&place=Baner&radiusKm=2');
    expect(await screen.findByText('No chargers here yet')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '0 chargers within 2 km of Baner' }),
    ).toBeInTheDocument();
  });
});
