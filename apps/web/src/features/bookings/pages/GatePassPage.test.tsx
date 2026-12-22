import type { GatePassDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { fail, ok } from '@/test/fixtures';
import { GatePassPage } from './GatePassPage';

const ID = 'b0c1d2e3-f4a5-4b6c-8d7e-9f0a1b2c3d4e';
const SIGNATURE = 'abcdefghijklmnopqrstuv';

const pass: GatePassDto = {
  status: 'VALID_NOW',
  chargerTitle: 'Home wallbox in Baner',
  locality: 'Baner',
  city: 'Pune',
  hostName: 'Asha',
  driverFirstName: 'Rohan',
  vehicle: 'Vida VX2 Plus',
  registrationNumber: 'MH 12 AB 1234',
  startAt: '2026-12-21T12:30:00.000Z',
  endAt: '2026-12-21T13:30:00.000Z',
  validFrom: '2026-12-21T12:15:00.000Z',
  validUntil: '2026-12-21T13:30:00.000Z',
  timezone: 'Asia/Kolkata',
};

function renderPage(response: Response) {
  const fetchMock = vi.fn<typeof fetch>(async () => response);
  vi.stubGlobal('fetch', fetchMock);
  const router = createMemoryRouter([{ path: '/gate/:id/:signature', element: <GatePassPage /> }], {
    initialEntries: [`/gate/${ID}/${SIGNATURE}`],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return fetchMock;
}

describe('GatePassPage', () => {
  it('shows the guard a big status, the vehicle number and the time, without signing in', async () => {
    const fetchMock = renderPage(ok(pass));
    expect(
      await screen.findByRole('heading', { name: 'Valid now: let them in' }),
    ).toBeInTheDocument();
    expect(screen.getByText('MH 12 AB 1234')).toBeInTheDocument();
    expect(screen.getByText('Vida VX2 Plus')).toBeInTheDocument();
    expect(screen.getByText('Rohan')).toBeInTheDocument();
    expect(screen.getByText(/Until Mon, 21 Dec, 7:00 pm/)).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`/api/v1/gate-passes/${ID}/${SIGNATURE}`);
    expect(new Headers(init?.headers).has('Authorization')).toBe(false);
  });

  it('says plainly when a pass is not valid or does not exist', async () => {
    renderPage(ok({ ...pass, status: 'NOT_VALID' }));
    expect(await screen.findByRole('heading', { name: 'Not valid' })).toBeInTheDocument();
  });

  it('explains a broken link', async () => {
    renderPage(
      fail(404, 'NOT_FOUND', 'This gate pass does not exist. Ask the driver for a new link.'),
    );
    expect(await screen.findByText(/does not exist/)).toBeInTheDocument();
  });
});
