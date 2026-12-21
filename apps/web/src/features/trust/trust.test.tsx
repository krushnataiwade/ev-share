import type { BookingDto, ChargerReviewsDto, ReviewDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth';
import { ok, testBooking, testCharger, testSession, testSummary } from '@/test/fixtures';
import { ChargerReviews } from './components/ChargerReviews';
import { FavoriteButton } from './components/FavoriteButton';
import { ReportProblem } from './components/ReportProblem';
import { ReviewCard } from './components/ReviewCard';

type Handler = (url: string, init?: RequestInit) => Response;

function renderWith(ui: ReactNode, handler: Handler) {
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => handler(String(input), init));
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
  const sent = () =>
    fetchMock.mock.calls
      .filter(([, init]) => init?.method && init.method !== 'GET')
      .map(([url, init]) => [
        init?.method,
        String(url),
        init?.body ? JSON.parse(String(init.body)) : null,
      ]);
  return { user: userEvent.setup(), sent };
}

const review: ReviewDto = {
  id: '5d0c3a8e-1f2b-4c3d-9e8f-7a6b5c4d3e2f',
  rating: 4,
  comment: 'Easy to find, guard was helpful.',
  authorName: 'Asha',
  createdAt: '2026-12-21T14:00:00.000Z',
  hostReply: null,
  hostRepliedAt: null,
};

const completed: BookingDto = {
  ...testBooking,
  status: 'COMPLETED',
  completedAt: '2026-12-21T13:30:00.000Z',
  canReview: true,
};

afterEach(() => useAuthStore.getState().clear());

describe('ReviewCard', () => {
  it('lets the driver rate a completed booking, and asks for stars first', async () => {
    const { user, sent } = renderWith(<ReviewCard booking={completed} />, () =>
      ok({ ...completed, canReview: false, review }, 201),
    );

    await user.click(screen.getByRole('button', { name: 'Post review' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose 1 to 5 stars.');
    expect(sent()).toEqual([]);

    await user.click(screen.getByRole('radio', { name: '4 stars' }));
    await user.type(screen.getByLabelText(/What was it like/), 'Easy to find');
    await user.click(screen.getByRole('button', { name: 'Post review' }));

    expect(sent()).toEqual([
      ['POST', `/api/v1/bookings/${completed.id}/review`, { rating: 4, comment: 'Easy to find' }],
    ]);
  });

  it('shows nothing when the booking cannot be reviewed', () => {
    const { container } = render(<ReviewCard booking={testBooking} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lets the host reply once to the review', async () => {
    const asHost: BookingDto = { ...completed, canReview: false, review, viewerRole: 'HOST' };
    const { user, sent } = renderWith(<ReviewCard booking={asHost} />, () =>
      ok({ ...review, hostReply: 'Thank you!' }),
    );

    expect(screen.getByRole('heading', { name: 'The driver’s review' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Reply to this review/), 'Thank you!');
    await user.click(screen.getByRole('button', { name: 'Post reply' }));

    expect(sent()).toEqual([
      ['POST', `/api/v1/reviews/${review.id}/reply`, { reply: 'Thank you!' }],
    ]);
  });
});

describe('ChargerReviews', () => {
  it('shows the average, the breakdown and the reviews with host replies', async () => {
    const data: ChargerReviewsDto = {
      rating: { average: 4.5, count: 2 },
      distribution: [0, 0, 0, 1, 1],
      reviews: [
        { ...review, id: 'r2', rating: 5, comment: 'Great host', hostReply: 'Come again!' },
        review,
      ],
    };
    renderWith(<ChargerReviews chargerId={testCharger.id} />, () => ok(data));

    expect(await screen.findByText('4.5')).toBeInTheDocument();
    expect(screen.getByText('2 reviews')).toBeInTheDocument();
    expect(screen.getByText('Great host')).toBeInTheDocument();
    expect(screen.getByText('Come again!')).toBeInTheDocument();
  });

  it('says so when there are no reviews yet', async () => {
    renderWith(<ChargerReviews chargerId={testCharger.id} />, () =>
      ok({ rating: null, distribution: [0, 0, 0, 0, 0], reviews: [] }),
    );
    expect(await screen.findByText(/No reviews yet/)).toBeInTheDocument();
  });
});

describe('FavoriteButton and ReportProblem', () => {
  it('are hidden from visitors', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <FavoriteButton chargerId={testCharger.id} />
        <ReportProblem chargerId={testCharger.id} />
      </QueryClientProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('saves a charger', async () => {
    useAuthStore.getState().setSession(testSession());
    const { user, sent } = renderWith(
      <FavoriteButton chargerId={testSummary.id} />,
      (_url, init) => (init?.method === 'PUT' ? new Response(null, { status: 204 }) : ok([])),
    );

    const button = await screen.findByRole('button', { name: 'Save' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await user.click(button);
    expect(sent()).toEqual([['PUT', `/api/v1/favorites/${testSummary.id}`, null]]);
  });

  it('sends a problem report with a category', async () => {
    useAuthStore.getState().setSession(testSession());
    const { user, sent } = renderWith(<ReportProblem chargerId={testCharger.id} />, () =>
      ok({ id: 'x' }, 201),
    );

    await user.click(screen.getByRole('button', { name: 'Report a problem' }));
    const send = screen.getByRole('button', { name: 'Send report' });
    expect(send).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: /did not work/ }));
    await user.type(screen.getByLabelText(/Tell us more/), 'The socket sparks when plugged in.');
    await user.click(send);

    expect(await screen.findByRole('status')).toHaveTextContent('Thank you');
    expect(sent()).toEqual([
      [
        'POST',
        '/api/v1/reports',
        {
          chargerId: testCharger.id,
          category: 'CHARGER_FAULT',
          description: 'The socket sparks when plugged in.',
        },
      ],
    ]);
  });
});
