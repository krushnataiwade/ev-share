import type { BookingProposalDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth';
import { fail, ok, testBooking, testSession } from '@/test/fixtures';
import { ChatWidget } from './ChatWidget';

const proposal: BookingProposalDto = {
  id: '5d2f8a61-3b7e-4c1a-9f0d-8e6b4a2c1d3f',
  chargerId: testBooking.charger.id,
  chargerTitle: 'Covered parking, 15 A socket',
  locality: 'Baner',
  startAt: '2026-12-21T12:30:00.000Z',
  endAt: '2026-12-21T14:30:00.000Z',
  timeLabel: 'Mon, 21 Dec, 6:00 pm – 8:00 pm',
  vehicle: { id: 'c3a1b2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d', nickname: 'Vida' },
  bookingMode: 'INSTANT',
  pricingModel: 'PER_HOUR',
  unitPrice: 1500,
  estimatedAmount: 3000,
  expiresAt: '2026-12-21T04:40:00.000Z',
};

type Reply = Response | ((body: unknown) => Response);

/** Answers each POST in turn and records what the widget sent. */
function stubServer(...replies: Reply[]) {
  const sent: { url: string; body: unknown }[] = [];
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
    sent.push({ url: String(input), body });
    const next = replies.shift();
    if (!next) throw new Error(`Unexpected request to ${String(input)}`);
    return typeof next === 'function' ? next(body) : next;
  });
  vi.stubGlobal('fetch', fetchMock);
  return sent;
}

function renderWidget() {
  useAuthStore.getState().setSession(testSession());
  const router = createMemoryRouter(
    [
      { path: '/', element: <ChatWidget name="Asha Rao" /> },
      { path: '/bookings/:id', element: <h1>Booking page</h1> },
    ],
    { initialEntries: ['/'] },
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, user: userEvent.setup() };
}

afterEach(() => useAuthStore.getState().clear());

describe('ChatWidget', () => {
  it('sends the conversation and shows the reply', async () => {
    const sent = stubServer(
      ok({ reply: 'I found 2 chargers near Baner.', proposal: null }),
      ok({ reply: 'Covered parking is free from 6:00 pm.', proposal: null }),
    );
    const { user } = renderWidget();

    await user.click(screen.getByRole('button', { name: 'Open ChargeMate chat' }));
    expect(screen.getByRole('dialog', { name: 'ChargeMate chat' })).toHaveTextContent('Hi Asha!');

    await user.click(screen.getByRole('button', { name: 'Find a charger near Baner, Pune' }));
    expect(await screen.findByText('I found 2 chargers near Baner.')).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: 'Message ChargeMate' }),
      'Free tonight?{Enter}',
    );
    expect(await screen.findByText('Covered parking is free from 6:00 pm.')).toBeInTheDocument();

    expect(sent[1]).toEqual({
      url: '/api/v1/assistant/chat',
      body: {
        messages: [
          { role: 'user', text: 'Find a charger near Baner, Pune' },
          { role: 'assistant', text: 'I found 2 chargers near Baner.' },
          { role: 'user', text: 'Free tonight?' },
        ],
      },
    });
  });

  it('books only when the user presses Confirm, then opens the booking', async () => {
    const sent = stubServer(
      ok({ reply: 'Here it is. Press Confirm to book.', proposal }),
      ok(testBooking, 201),
    );
    const { router, user } = renderWidget();

    await user.click(screen.getByRole('button', { name: 'Open ChargeMate chat' }));
    await user.type(screen.getByRole('textbox', { name: 'Message ChargeMate' }), 'Yes{Enter}');

    const card = await screen.findByRole('region', { name: /Suggested booking/ });
    expect(card).toHaveTextContent('Mon, 21 Dec, 6:00 pm – 8:00 pm');
    expect(card).toHaveTextContent('₹30 (₹15 per hour)');
    expect(card).toHaveTextContent('Vida');
    expect(sent).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('heading', { name: 'Booking page' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/bookings/${testBooking.id}`);
    expect(sent[1]).toEqual({
      url: '/api/v1/assistant/confirm',
      body: { proposalId: proposal.id },
    });
  });

  it('gives the message back when ChargeMate is busy', async () => {
    stubServer(
      fail(
        503,
        'SERVICE_UNAVAILABLE',
        'ChargeMate is busy right now. Please try again in a minute.',
      ),
    );
    const { user } = renderWidget();

    await user.click(screen.getByRole('button', { name: 'Open ChargeMate chat' }));
    const input = screen.getByRole('textbox', { name: 'Message ChargeMate' });
    await user.type(input, 'Chargers in Wakad?{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('ChargeMate is busy right now.');
    expect(input).toHaveValue('Chargers in Wakad?');
  });

  it('cancels a suggestion without booking and tells the model', async () => {
    const sent = stubServer(
      ok({ reply: 'Press Confirm to book.', proposal }),
      ok({ reply: 'No problem.', proposal: null }),
    );
    const { user } = renderWidget();

    await user.click(screen.getByRole('button', { name: 'Open ChargeMate chat' }));
    await user.type(screen.getByRole('textbox', { name: 'Message ChargeMate' }), 'Book it{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('region', { name: /Suggested booking/ })).toHaveTextContent(
      'Not booked',
    );
    expect(screen.queryByRole('button', { name: 'Confirm booking' })).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Message ChargeMate' }), 'Ok{Enter}');
    await screen.findByText('No problem.');
    expect(sent.map((s) => s.url)).toEqual(['/api/v1/assistant/chat', '/api/v1/assistant/chat']);
    expect(sent[1]?.body).toMatchObject({
      messages: [
        { role: 'user', text: 'Book it' },
        { role: 'assistant', text: 'Press Confirm to book.' },
        { role: 'assistant', text: 'Okay, I did not book it.' },
        { role: 'user', text: 'Ok' },
      ],
    });
  });
});
