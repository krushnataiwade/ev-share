import type { NotificationDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth';
import { envelope, ok, testBooking, testSession } from '@/test/fixtures';
import { NotificationBell } from './NotificationBell';

const notice: NotificationDto = {
  id: 'f1e2d3c4-b5a6-4978-8a9b-0c1d2e3f4a5b',
  type: 'BOOKING_CONFIRMED',
  title: 'Request accepted',
  body: 'Covered parking, Mon, 21 Dec, 6:00 pm – 7:00 pm.',
  bookingId: testBooking.id,
  readAt: null,
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
};

afterEach(() => useAuthStore.getState().clear());

describe('NotificationBell', () => {
  it('shows the unread count, lists notifications and opens the booking', async () => {
    useAuthStore.getState().setSession(testSession());
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/unread-count')) return ok({ count: 2 });
      if (url.includes('/notifications?')) {
        return envelope(200, {
          success: true,
          data: [notice],
          meta: { page: 1, limit: 8, total: 1 },
        });
      }
      return ok({ ...notice, readAt: new Date().toISOString() });
    });
    vi.stubGlobal('fetch', fetchMock);

    const router = createMemoryRouter(
      [
        { path: '/', element: <NotificationBell /> },
        { path: '/bookings/:id', element: <h1>Booking page</h1> },
      ],
      { initialEntries: ['/'] },
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    const item = await screen.findByRole('menuitem', { name: /Request accepted/ });
    expect(item).toHaveTextContent('5 minutes ago');
    await user.click(item);

    expect(router.state.location.pathname).toBe(`/bookings/${testBooking.id}`);
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url) === `/api/v1/notifications/${notice.id}/read` && init?.method === 'POST',
      ),
    ).toBe(true);
  });
});
