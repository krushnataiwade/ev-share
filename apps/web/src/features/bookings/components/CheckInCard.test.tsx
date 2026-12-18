import type { BookingDto, BookingPassDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, ok, testBooking, testChargingSession } from '@/test/fixtures';
import { CheckInCard } from './CheckInCard';
import { SessionCard } from './SessionCard';

type Reply = Response | (() => Response);

/** Answers `METHOD /path` with the given reply; records every call. */
function mockApi(routes: Record<string, Reply>) {
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const reply = routes[`${init?.method ?? 'GET'} ${String(input)}`];
    if (!reply) return fail(404, 'NOT_FOUND', 'Not mocked');
    return typeof reply === 'function' ? reply() : reply.clone();
  });
  vi.stubGlobal('fetch', fetchMock);
  const calls = () =>
    fetchMock.mock.calls.map(([url, init]) => [
      `${init?.method ?? 'GET'} ${String(url)}`,
      init?.body ? JSON.parse(String(init.body)) : undefined,
    ]);
  return { calls };
}

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return userEvent.setup();
}

const base = `/api/v1/bookings/${testBooking.id}`;
const pass: BookingPassDto = {
  bookingId: testBooking.id,
  token: 'AbCdEfGhIjKlMnOpQrSt_-',
  code: '042917',
  expiresAt: '2026-12-21T12:45:00.000Z',
};
const checkedIn: BookingDto = {
  ...testBooking,
  status: 'CHECKED_IN',
  checkedInAt: '2026-12-21T12:25:00.000Z',
};

beforeEach(() => {
  // Only the clock is fake; timers stay real so user events work.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-21T12:25:00.000Z')); // 5:55 pm, inside the window
});
afterEach(() => vi.useRealTimers());

describe('CheckInCard', () => {
  it('tells the driver when check-in opens', () => {
    vi.setSystemTime(new Date('2026-12-21T10:00:00.000Z'));
    mockApi({});
    renderWithClient(<CheckInCard booking={testBooking} />);
    expect(
      screen.getByText(
        /Check-in opens at Mon, 21 Dec, 5:45 pm, 15 minutes before the start, and closes at Mon, 21 Dec, 6:15 pm\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open check-in pass/ })).not.toBeInTheDocument();
  });

  it('shows the driver a QR pass with a code, and checks in with its token', async () => {
    const api = mockApi({
      [`POST ${base}/pass`]: ok(pass),
      [`POST ${base}/check-in`]: ok(checkedIn),
    });
    const user = renderWithClient(<CheckInCard booking={testBooking} />);

    await user.click(screen.getByRole('button', { name: 'Open check-in pass' }));
    expect(await screen.findByRole('img', { name: 'Check-in QR code' })).toBeInTheDocument();
    expect(screen.getByLabelText('Check-in code 0 4 2 9 1 7')).toHaveTextContent('042 917');

    await user.click(screen.getByRole('button', { name: 'Check in myself' }));
    expect(api.calls()).toEqual([
      [`POST ${base}/pass`, undefined],
      [`POST ${base}/check-in`, { token: pass.token }],
    ]);
  });

  it('lets the host check in by code and shows a wrong code under the field', async () => {
    let attempts = 0;
    const api = mockApi({
      [`POST ${base}/check-in`]: () =>
        ++attempts === 1
          ? fail(400, 'VALIDATION_ERROR', 'Wrong code. 4 tries left.', [
              { path: 'code', message: 'Wrong code. 4 tries left.' },
            ])
          : ok({ ...checkedIn, viewerRole: 'HOST' }),
    });
    const user = renderWithClient(<CheckInCard booking={{ ...testBooking, viewerRole: 'HOST' }} />);

    const field = screen.getByLabelText('Check-in code');
    await user.type(field, '111 111');
    await user.click(screen.getByRole('button', { name: 'Check in Asha Rao' }));
    expect(await screen.findByText('Wrong code. 4 tries left.')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, '042 917');
    await user.click(screen.getByRole('button', { name: 'Check in Asha Rao' }));
    expect(api.calls().map(([, body]) => body)).toEqual([{ code: '111111' }, { code: '042917' }]);
  });

  it('reports an access problem only with an explanation', async () => {
    const api = mockApi({
      [`POST ${base}/report-access-failure`]: ok({ ...testBooking, status: 'CANCELLED' }),
    });
    const user = renderWithClient(<CheckInCard booking={testBooking} />);

    await user.click(screen.getByRole('button', { name: 'Could not get to the charger?' }));
    const report = screen.getByRole('button', { name: 'Report and cancel booking' });
    expect(report).toBeDisabled();
    await user.type(screen.getByLabelText('What went wrong?'), 'Gate was locked');
    await user.click(report);
    expect(api.calls()).toEqual([
      [`POST ${base}/report-access-failure`, { note: 'Gate was locked' }],
    ]);
  });
});

describe('SessionCard', () => {
  it('starts a simulated session with the battery levels and the chosen speed', async () => {
    const withCar: BookingDto = {
      ...checkedIn,
      vehicle: { id: 'v1', nickname: 'Vida', make: 'Hero', model: 'VX2 Plus' },
    };
    const api = mockApi({
      [`POST ${base}/session`]: ok({ ...withCar, session: testChargingSession }, 201),
    });
    const user = renderWithClient(<SessionCard booking={withCar} />);

    expect(screen.getByRole('note')).toHaveTextContent(
      'SIMULATION: EV Share is not controlling or measuring this charger.',
    );
    const now = screen.getByLabelText('Charge now (%)');
    await user.clear(now);
    await user.type(now, '25');
    await user.selectOptions(screen.getByLabelText('Simulation speed'), '60');
    await user.click(screen.getByRole('button', { name: 'Start charging (simulated)' }));
    expect(api.calls()).toEqual([
      [`POST ${base}/session`, { simulationSpeed: 60, startSocPct: 25, targetSocPct: 80 }],
    ]);
  });

  it('shows the running session to the driver with Stop, and to the host without it', async () => {
    const running: BookingDto = { ...checkedIn, session: testChargingSession };
    const api = mockApi({
      [`POST ${base}/session/stop`]: ok(running),
      [`POST ${base}/check-out`]: ok({ ...running, status: 'COMPLETED' }),
    });
    const user = renderWithClient(<SessionCard booking={running} />);

    expect(screen.getByText('Battery 35.4%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Battery charge' })).toHaveAttribute(
      'aria-valuenow',
      '35.4',
    );
    expect(screen.getByText('0.58 kWh')).toBeInTheDocument();
    expect(screen.getByText('Demo speed 60×')).toBeInTheDocument();
    expect(screen.getByText(/No payment taken/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Stop charging' }));
    await user.click(screen.getByRole('button', { name: 'Check out' }));
    expect(api.calls().map(([call]) => call)).toEqual([
      `POST ${base}/session/stop`,
      `POST ${base}/check-out`,
    ]);
  });

  it('gives the host check-out but not the driver’s controls', () => {
    mockApi({});
    renderWithClient(<SessionCard booking={{ ...checkedIn, viewerRole: 'HOST' }} />);
    expect(screen.getByText('Waiting for Asha Rao to start charging.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start charging/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check out' })).toBeInTheDocument();
  });
});
