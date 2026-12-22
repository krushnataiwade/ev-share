import type { BookingDto, MeterReadingDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ok, testBooking } from '@/test/fixtures';
import { MeterCard } from './MeterCard';

const reading = (overrides: Partial<MeterReadingDto> = {}): MeterReadingDto => ({
  valueKwh: 1234.5,
  aiValueKwh: 1234.5,
  aiNote: null,
  readBy: 'AI',
  photoUrl: '/files/meters/x.webp',
  createdAt: '2026-12-21T12:31:00.000Z',
  updatedAt: '2026-12-21T12:31:00.000Z',
  ...overrides,
});

const checkedIn: BookingDto = {
  ...testBooking,
  status: 'CHECKED_IN',
  pricingModel: 'PER_KWH',
  unitPrice: 1500,
};

function renderCard(booking: BookingDto, after: BookingDto = booking) {
  const fetchMock = vi.fn<typeof fetch>(async () => ok(after));
  vi.stubGlobal('fetch', fetchMock);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeterCard booking={booking} />
    </QueryClientProvider>,
  );
  return { fetchMock, user: userEvent.setup() };
}

describe('MeterCard', () => {
  it('sends the meter photo with its kind while checked in', async () => {
    const { fetchMock, user } = renderCard(checkedIn);
    expect(screen.getByRole('heading', { name: 'Meter reading' })).toBeInTheDocument();
    const file = new File(['jpeg'], 'meter.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText('Take meter photo'), file);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`/api/v1/bookings/${testBooking.id}/meter-readings`);
    const body = init?.body as FormData;
    expect(body.get('kind')).toBe('START');
    expect(body.get('photo')).toBeInstanceOf(File);
  });

  it('shows what the AI read and lets the person correct it', async () => {
    const { fetchMock, user } = renderCard({
      ...checkedIn,
      meter: { ...checkedIn.meter, start: reading() },
    });
    expect(screen.getByText(/AI read 1234.5 kWh/)).toBeInTheDocument();
    const input = screen.getByLabelText('Reading (kWh)');
    expect(input).toHaveValue(1234.5);
    await user.clear(input);
    await user.type(input, '1234.8');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`/api/v1/bookings/${testBooking.id}/meter-readings/START`);
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(String(init?.body))).toEqual({ valueKwh: 1234.8 });
  });

  it('shows the energy and the amount by meter once both are confirmed', () => {
    renderCard({
      ...checkedIn,
      status: 'COMPLETED',
      meter: {
        start: reading({ readBy: 'PERSON' }),
        end: reading({ valueKwh: 1239.9, readBy: 'PERSON' }),
        energyKwh: 5.4,
        amount: 8100,
        warning: null,
      },
    });
    expect(screen.getByText('5.4 kWh')).toBeInTheDocument();
    expect(screen.getByText('₹81')).toBeInTheDocument();
    expect(screen.queryByText('Take meter photo')).not.toBeInTheDocument();
  });

  it('stays hidden before check-in when there are no readings', () => {
    renderCard(testBooking);
    expect(screen.queryByText('Meter reading')).not.toBeInTheDocument();
  });
});
