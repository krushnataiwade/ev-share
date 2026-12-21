import type { AdminReportDto, AdminStatsDto, HostEarningsDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EarningsCard } from '@/features/hosts/components/EarningsCard';
import { useAuthStore } from '@/stores/auth';
import { ok, testSession, testUser } from '@/test/fixtures';
import { AdminPage } from './pages/AdminPage';

function renderWith(ui: React.ReactNode, handler: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => handler(String(input), init));
  vi.stubGlobal('fetch', fetchMock);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
  return { fetchMock, user: userEvent.setup() };
}

afterEach(() => useAuthStore.getState().clear());

describe('EarningsCard', () => {
  it('shows simulated earnings after commission and the last months', async () => {
    const session = testSession();
    useAuthStore
      .getState()
      .setSession({ ...session, user: { ...testUser, roles: ['USER', 'HOST'] } });
    const earnings: HostEarningsDto = {
      completedBookings: 3,
      upcomingBookings: 1,
      pendingRequests: 2,
      grossPaise: 9000,
      commissionPaise: 900,
      netPaise: 8100,
      energyKwh: 1.7,
      months: [{ month: '2026-12', label: 'Dec 2026', bookings: 3, netPaise: 8100 }],
      chargers: [],
    };
    renderWith(<EarningsCard />, () => ok(earnings));

    expect(await screen.findByRole('heading', { name: 'Earnings' })).toBeInTheDocument();
    expect(screen.getByText(/no money is collected/)).toBeInTheDocument();
    expect(screen.getByText('after ₹9 commission')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Dec 2026 3 ₹81' })).toBeInTheDocument();
  });
});

describe('AdminPage', () => {
  const stats: AdminStatsDto = {
    users: 12,
    suspendedUsers: 1,
    hosts: 3,
    activeChargers: 4,
    suspendedChargers: 0,
    bookings: { total: 20, completed: 11, upcoming: 3, cancelled: 4 },
    openReports: 1,
  };
  const report: AdminReportDto = {
    id: 'r1',
    category: 'SAFETY',
    description: 'Loose wires near the socket.',
    status: 'OPEN',
    chargerId: 'c1',
    bookingId: null,
    reviewId: null,
    resolutionNote: null,
    createdAt: new Date().toISOString(),
    reporterName: 'Arjun Mehta',
    chargerTitle: 'Home charger in Baner',
    reviewText: null,
  };

  it('shows the numbers, and suspends a reported charger with a reason', async () => {
    const { fetchMock, user } = renderWith(<AdminPage />, (url, init) => {
      if (init?.method === 'PATCH') return new Response(null, { status: 204 });
      if (url.includes('/admin/reports')) return ok([report]);
      if (url.includes('/admin/audit-logs')) return ok([]);
      return ok(stats);
    });

    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('1 suspended')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reports' }));
    expect(await screen.findByText('Loose wires near the socket.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Suspend charger' }));
    const confirm = screen.getByRole('button', { name: 'Confirm: Suspend charger' });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText(/Reason for/), 'Unsafe wiring');
    await user.click(confirm);

    const patches = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH');
    expect(patches.map(([url, init]) => [String(url), JSON.parse(String(init?.body))])).toEqual([
      ['/api/v1/admin/chargers/c1/status', { status: 'SUSPENDED', reason: 'Unsafe wiring' }],
    ]);
  });
});
