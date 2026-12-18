import type { FreeSlotsDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth';
import { fail, ok, testBooking, testCharger, testSession } from '@/test/fixtures';
import { BookingForm } from './BookingForm';

// testCharger: REQUEST mode, ₹80/hour, bookings of 1–4 h.
const slots: FreeSlotsDto = {
  chargerId: testCharger.id,
  timezone: 'Asia/Kolkata',
  bookingMode: 'REQUEST',
  slotMinutes: 30,
  minBookingMinutes: 60,
  maxBookingMinutes: 240,
  from: '2026-12-21T05:00:00.000Z',
  to: '2026-12-28T05:00:00.000Z',
  windows: [
    { startAt: '2026-12-21T12:30:00.000Z', endAt: '2026-12-21T16:30:00.000Z' },
    { startAt: '2026-12-22T12:30:00.000Z', endAt: '2026-12-22T14:30:00.000Z' },
  ],
};

function renderForm() {
  const router = createMemoryRouter(
    [
      { path: '/chargers/:id', element: <BookingForm charger={testCharger} /> },
      { path: '/bookings/:id', element: <h1>Booking page</h1> },
      { path: '/login', element: <h1>Sign in page</h1> },
    ],
    { initialEntries: [`/chargers/${testCharger.id}`] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, user: userEvent.setup() };
}

/** Answers by URL; `book` handles POST /bookings. */
function mockApi(book: () => Response = () => ok(testBooking, 201)) {
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url.includes('/availability')) return ok(slots);
    if (url.endsWith('/vehicles')) return ok([]);
    if (url.endsWith('/bookings') && init?.method === 'POST') return book();
    throw new Error(`Unexpected ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => useAuthStore.getState().clear());

describe('BookingForm', () => {
  it('lets visitors pick a time and sends them to sign in to book', async () => {
    useAuthStore.getState().clear();
    mockApi();
    const { router, user } = renderForm();

    expect(await screen.findByRole('button', { name: 'Mon, 21 Dec' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('combobox', { name: 'Start' })).toHaveDisplayValue('6:00 pm');
    expect(screen.getByRole('combobox', { name: 'Length' })).toHaveDisplayValue('1 h');
    expect(screen.getByText('Mon, 21 Dec, 6:00 pm – 7:00 pm')).toBeInTheDocument();
    expect(screen.getByText('₹80 for 1 h')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sign in to book' }));
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe(
      `?next=${encodeURIComponent(`/chargers/${testCharger.id}`)}`,
    );
  });

  it('sends a request with an Idempotency-Key and opens the booking', async () => {
    useAuthStore.getState().setSession(testSession());
    const fetchMock = mockApi();
    const { router, user } = renderForm();

    await user.click(await screen.findByRole('button', { name: 'Tue, 22 Dec' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Start' }), '6:30 pm');
    // Only 90 minutes remain in Tuesday's window from 6:30 pm.
    expect(
      Array.from(
        (screen.getByRole('combobox', { name: 'Length' }) as HTMLSelectElement).options,
      ).map((o) => o.text),
    ).toEqual(['1 h', '1 h 30 min']);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Length' }), '1 h 30 min');
    expect(screen.getByText('₹120 for 1 h 30 min')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(router.state.location.pathname).toBe(`/bookings/${testBooking.id}`);

    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST') ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      chargerId: testCharger.id,
      startAt: '2026-12-22T13:00:00.000Z',
      endAt: '2026-12-22T14:30:00.000Z',
      vehicleId: null,
    });
    expect(new Headers(init?.headers).get('Idempotency-Key')).toMatch(/^[\w-]{36}$/);
  });

  it('explains a taken slot and reloads the free times', async () => {
    useAuthStore.getState().setSession(testSession());
    const fetchMock = mockApi(() =>
      fail(409, 'SLOT_UNAVAILABLE', 'This time was just booked by someone else.'),
    );
    const { user } = renderForm();

    await user.click(await screen.findByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('This time was just booked by someone else.')).toBeVisible();
    const availabilityCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/availability'),
    );
    expect(availabilityCalls).toHaveLength(2);
  });

  it('tells hosts that this is their own charger', async () => {
    useAuthStore.getState().setSession({
      ...testSession(),
      user: { ...testSession().user, id: testCharger.host.id },
    });
    mockApi();
    renderForm();
    expect(screen.getByText(/This is your charger/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /request|book/i })).not.toBeInTheDocument();
  });
});
