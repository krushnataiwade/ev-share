import {
  type ChargerScoresDto,
  type ChargerSummaryDto,
  computeReliability,
  rankMatches,
} from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ResultCard } from '@/features/discovery/components/ResultCard';
import { ok, testCharger, testSummary } from '@/test/fixtures';
import { TrustPanel } from './components/TrustPanel';

const reliability = computeReliability({
  completed: 12,
  hostCancels: 1,
  hostLateCancels: 0,
  accessFailures: 0,
  expiredRequests: 0,
  ratingSum: 50,
  ratingCount: 11,
  faultReports: 0,
});

describe('TrustPanel', () => {
  it('shows reliability with its band, availability, and the working on request', async () => {
    const scores: ChargerScoresDto = {
      reliability,
      availability: { level: 'HOST_CONFIRMED', label: 'Host confirmed availability 3 h ago' },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => ok(scores)),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TrustPanel chargerId={testCharger.id} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(`${reliability.score} · Excellent`)).toBeInTheDocument();
    expect(screen.getByText('Host confirmed availability 3 h ago')).toBeInTheDocument();
    expect(screen.getByText(/does not connect to this charger/)).toBeInTheDocument();

    await userEvent.setup().click(screen.getByText('How is this calculated?'));
    expect(screen.getByText('Bookings honoured')).toBeVisible();
    expect(screen.getByText(/never lowers the score/)).toBeVisible();
  });
});

describe('ResultCard', () => {
  it('shows a best-match score with its explanation and breakdown', async () => {
    const match = rankMatches(
      [
        {
          id: testSummary.id,
          distanceKm: 0.2,
          hourlyCostPaise: testSummary.estimatedHourlyCostPaise,
          powerKw: testSummary.powerKw,
          reliability: testSummary.reliability,
          availability: testSummary.availability,
        },
      ],
      'BALANCED',
      10,
    ).get(testSummary.id)!;
    const charger: ChargerSummaryDto = { ...testSummary, match };
    render(
      <MemoryRouter>
        <ul>
          <ResultCard charger={charger} />
        </ul>
      </MemoryRouter>,
    );

    expect(screen.getByText(`Match ${match.score}`)).toBeInTheDocument();
    expect(screen.getByText(/Ranked #1: /)).toBeInTheDocument();
    expect(screen.getByText('New charger: not enough bookings to rate yet.')).toBeInTheDocument();
    expect(screen.getByText(/Reliability: New: not enough data yet/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByText('How is this calculated?'));
    expect(screen.getByText('Availability confidence')).toBeVisible();
  });
});
