import type { BookingDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ok, testBooking } from '@/test/fixtures';
import { BookingPage } from './BookingPage';

function renderPage(booking: BookingDto, after?: BookingDto) {
  const fetchMock = vi.fn<typeof fetch>(async (_input, init) =>
    ok(init?.method === 'POST' && after ? after : booking),
  );
  vi.stubGlobal('fetch', fetchMock);
  const router = createMemoryRouter([{ path: '/bookings/:id', element: <BookingPage /> }], {
    initialEntries: [`/bookings/${booking.id}`],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { fetchMock, user: userEvent.setup() };
}

const posts = (fetchMock: ReturnType<typeof vi.fn<typeof fetch>>) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([url, init]) => [String(url), JSON.parse(String(init?.body))]);

describe('BookingPage', () => {
  it('shows a confirmed driver the address, and cancels with a note', async () => {
    const cancelled: BookingDto = {
      ...testBooking,
      status: 'CANCELLED',
      cancelledBy: 'USER',
      cancelledAt: '2026-12-20T11:00:00.000Z',
      cancellationNote: 'Plans changed',
      location: null,
    };
    const { fetchMock, user } = renderPage(testBooking, cancelled);

    expect(
      await screen.findByRole('heading', { name: 'Mon, 21 Dec, 6:00 pm – 7:00 pm' }),
    ).toBeInTheDocument();
    // Status badge and the history entry.
    expect(screen.getAllByText('Confirmed')).toHaveLength(2);
    expect(screen.getByText(/B-204, Green Meadows, Baner Road/)).toBeInTheDocument();
    expect(screen.getByText('Ask the guard for bay 14.')).toBeInTheDocument();
    expect(screen.getByText(/₹80 · ₹80 \/ hour/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    await user.type(screen.getByLabelText(/Reason/), 'Plans changed');
    await user.click(screen.getByRole('button', { name: 'Yes, cancel' }));

    expect(await screen.findByText(/Cancelled by you/)).toBeInTheDocument();
    expect(screen.queryByText(/Green Meadows/)).not.toBeInTheDocument();
    expect(posts(fetchMock)).toEqual([
      [`/api/v1/bookings/${testBooking.id}/cancel`, { note: 'Plans changed' }],
    ]);
  });

  it('gives a confirmed driver one-tap directions to the exact spot and a gate pass', async () => {
    renderPage(testBooking);
    expect(await screen.findByRole('heading', { name: 'How to get there' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Directions in Google Maps' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=18.559000,73.786800',
    );
    expect(screen.getByRole('link', { name: 'Directions in Apple Maps' })).toHaveAttribute(
      'href',
      'https://maps.apple.com/?daddr=18.559000,73.786800',
    );

    expect(screen.getByRole('heading', { name: 'Society gate pass' })).toBeVisible();
    const gateUrl = `${window.location.origin}${testBooking.gatePassPath}`;
    expect(screen.getByText(gateUrl)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Gate pass QR code' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Share on WhatsApp' }).getAttribute('href')).toContain(
      encodeURIComponent(gateUrl),
    );
  });

  it('lets the host accept or decline a request, and keeps the address from the driver', async () => {
    const request: BookingDto = {
      ...testBooking,
      status: 'PENDING',
      viewerRole: 'HOST',
      hostRespondBy: '2026-12-21T12:00:00.000Z',
      respondedAt: null,
    };
    const { fetchMock, user } = renderPage(request, { ...request, status: 'CONFIRMED' });

    expect(await screen.findByText(/Accept or decline by Mon, 21 Dec, 5:30 pm/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    await user.click(screen.getByRole('button', { name: 'Accept request' }));

    expect(await screen.findByText(/Asha Rao is coming/)).toBeInTheDocument();
    expect(posts(fetchMock)).toEqual([[`/api/v1/bookings/${testBooking.id}/approve`, {}]]);
  });

  it('tells a waiting driver when the host must answer', async () => {
    renderPage({
      ...testBooking,
      status: 'PENDING',
      hostRespondBy: '2026-12-21T12:00:00.000Z',
      location: null,
      gatePassPath: null,
    });
    expect(
      await screen.findByText(/Waiting for Asha to answer, at the latest by Mon, 21 Dec, 5:30 pm/),
    ).toBeVisible();
    expect(screen.queryByText('How to get there')).not.toBeInTheDocument();
    expect(screen.queryByText('Society gate pass')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeInTheDocument();
  });
});
