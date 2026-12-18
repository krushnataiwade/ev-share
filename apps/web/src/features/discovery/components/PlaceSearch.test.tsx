import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fail, ok } from '@/test/fixtures';
import { PlaceSearch } from './PlaceSearch';

function renderSearch() {
  const onSelect = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PlaceSearch current="" onSelect={onSelect} />
    </QueryClientProvider>,
  );
  return { onSelect, user: userEvent.setup() };
}

const places = [
  { label: 'Baner, Pune, Maharashtra', latitude: 18.559, longitude: 73.7845 },
  { label: 'Baner Hill, Pune, Maharashtra', latitude: 18.5493, longitude: 73.7864 },
];

describe('PlaceSearch', () => {
  it('suggests places after a pause in typing and picks one with the keyboard', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => ok(places));
    vi.stubGlobal('fetch', fetchMock);
    const { onSelect, user } = renderSearch();
    const box = screen.getByRole('combobox', { name: 'Search near a place' });

    await user.type(box, 'Baner');
    expect(
      await screen.findByRole('option', { name: 'Baner Hill, Pune, Maharashtra' }),
    ).toBeInTheDocument();
    // One request for the whole word, not one per keystroke.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toBe('/api/v1/geocode?q=Baner');

    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Baner Hill, Pune, Maharashtra' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith(places[1]);
    expect(box).toHaveValue('Baner Hill, Pune, Maharashtra');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('explains when address search is down', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => fail(503, 'SERVICE_UNAVAILABLE', 'Unavailable')),
    );
    const { user } = renderSearch();
    await user.type(screen.getByRole('combobox', { name: 'Search near a place' }), 'Baner');
    expect(await screen.findByText(/Address search is unavailable right now/)).toBeInTheDocument();
  });
});
