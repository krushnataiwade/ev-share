import type { VehicleDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/stores/auth';
import { ok, testCharger, testSession } from '@/test/fixtures';
import { ChargingCalculator } from './ChargingCalculator';

function renderCalculator() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ChargingCalculator charger={testCharger} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const nexon: VehicleDto = {
  id: '3f0c2a1e-5b6d-4c7e-8f9a-0b1c2d3e4f5a',
  nickname: 'Family Nexon',
  make: 'Tata',
  model: 'Nexon EV',
  registrationNumber: null,
  batteryCapacityKwh: 30,
  maxAcKw: 3.3,
  maxDcKw: 50,
  connectorTypes: ['CCS2'],
  isDefault: true,
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:00.000Z',
};

describe('ChargingCalculator', () => {
  it('estimates with typical values for visitors: 40 kWh, 20→80 %, car limited to 7.2 kW', async () => {
    useAuthStore.getState().clear();
    renderCalculator();
    // testCharger: AC 7.4 kW, ₹80/hour, bookings of 1–4 h.
    // 24 kWh into the battery, 26.7 kWh from the grid, 26.7 / 7.2 = 3 h 42 min → book 4 h = ₹320.
    expect(screen.getByText('₹320')).toBeInTheDocument();
    expect(screen.getByText('3 h 42 min')).toBeInTheDocument();
    expect(screen.getByText('4 h')).toBeInTheDocument();
    expect(screen.getByText('26.7 kWh')).toBeInTheDocument();
    expect(screen.getByText(/Your car limits charging to 7.2 kW/)).toBeInTheDocument();
    expect(screen.getByText(/This is an estimate/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('follows the inputs and explains impossible ones', async () => {
    useAuthStore.getState().clear();
    const user = renderCalculator();
    const battery = screen.getByLabelText('Battery (kWh)');
    await user.clear(battery);
    await user.type(battery, '10');
    // 6 kWh / 0.9 / 7.2 kW = 56 min → the 1 h minimum booking = ₹80.
    expect(screen.getByText('₹80')).toBeInTheDocument();
    expect(screen.getByText('56 min')).toBeInTheDocument();

    await user.clear(battery);
    await user.type(battery, '0');
    expect(screen.getByText('Enter 1 to 250 kWh')).toBeInTheDocument();
    expect(screen.queryByText('Estimated cost')).not.toBeInTheDocument();
  });

  it("uses the signed-in driver's default car and warns when its connectors do not fit", async () => {
    useAuthStore.getState().setSession(testSession());
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok([nexon])));
    renderCalculator();

    expect(await screen.findByRole('combobox', { name: 'Your car' })).toHaveValue(nexon.id);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Family Nexon uses CCS2; this charger offers Type 2.',
    );
    // 18 kWh / 0.9 / 3.3 kW = 6 h 4 min, but bookings here end at 4 h.
    expect(screen.getByText('6 h 4 min')).toBeInTheDocument();
    expect(screen.getByText(/longer than the longest booking here/)).toBeInTheDocument();
    useAuthStore.getState().clear();
  });
});
