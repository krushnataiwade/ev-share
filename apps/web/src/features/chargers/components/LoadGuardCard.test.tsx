import type { ChargerDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ok, testCharger } from '@/test/fixtures';
import { LoadGuardCard } from './LoadGuardCard';

function renderCard(charger: ChargerDto, after: ChargerDto = charger) {
  const fetchMock = vi.fn<typeof fetch>(async () => ok(after));
  vi.stubGlobal('fetch', fetchMock);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LoadGuardCard charger={charger} />
    </QueryClientProvider>,
  );
  return { fetchMock, user: userEvent.setup() };
}

describe('LoadGuardCard', () => {
  it('explains live whether the busy hours close, then saves the guard', async () => {
    const { fetchMock, user } = renderCard(testCharger);
    await user.type(screen.getByLabelText('Sanctioned load (kW)'), '8');
    await user.type(screen.getByLabelText('Home use in busy hours (kW)'), '2');
    expect(screen.getByText(/9.4 kW of your 8 kW/)).toBeInTheDocument();
    expect(screen.getByText(/6:00 PM – 10:00 PM will be closed for bookings/)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Sanctioned load (kW)'));
    await user.type(screen.getByLabelText('Sanctioned load (kW)'), '10');
    expect(screen.getByText(/0.6 kW to spare/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Turn on Load Guard' }));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`/api/v1/chargers/${testCharger.id}/load-guard`);
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({
      loadGuard: {
        sanctionedLoadKw: 10,
        homePeakKw: 2,
        busyStartMinute: 1080,
        busyEndMinute: 1320,
      },
    });
  });

  it('asks for the numbers before saving, and turns off', async () => {
    const guarded: ChargerDto = {
      ...testCharger,
      loadGuard: {
        sanctionedLoadKw: 8,
        homePeakKw: 2,
        busyStartMinute: 1080,
        busyEndMinute: 1320,
        closes: true,
        headroomKw: -1.4,
      },
    };
    const { fetchMock, user } = renderCard(guarded, { ...testCharger, loadGuard: null });
    expect(screen.getByText('On: busy hours are closed.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({ loadGuard: null });
  });

  it('shows field errors instead of sending an incomplete guard', async () => {
    const { fetchMock, user } = renderCard(testCharger);
    await user.click(screen.getByRole('button', { name: 'Turn on Load Guard' }));
    expect(screen.getByText(/sanctioned load/i, { selector: 'p' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
