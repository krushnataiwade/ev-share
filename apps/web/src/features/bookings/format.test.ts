import type { FreeSlotsDto } from '@ev-share/shared';
import { describe, expect, it } from 'vitest';
import { lengthOptions, startOptions, timeLabel } from './format';

const IST = 'Asia/Kolkata';

// Mon 21 Dec 18:00–22:00 and the night Tue 22 Dec 23:00 → Wed 01:00 (India time).
const slots: FreeSlotsDto = {
  chargerId: 'c',
  timezone: IST,
  bookingMode: 'REQUEST',
  slotMinutes: 30,
  minBookingMinutes: 60,
  maxBookingMinutes: 120,
  from: '2026-12-21T05:00:00.000Z',
  to: '2026-12-28T05:00:00.000Z',
  windows: [
    { startAt: '2026-12-21T12:30:00.000Z', endAt: '2026-12-21T16:30:00.000Z' },
    { startAt: '2026-12-22T17:30:00.000Z', endAt: '2026-12-22T19:30:00.000Z' },
  ],
};

describe('slot picking', () => {
  it('lists start times that leave room for the shortest booking, by local day', () => {
    const days = startOptions(slots);
    expect(days.map((d) => [d.key, d.label, d.starts.map((s) => timeLabel(s, IST))])).toEqual([
      [
        '2026-12-21',
        'Mon, 21 Dec',
        ['6:00 pm', '6:30 pm', '7:00 pm', '7:30 pm', '8:00 pm', '8:30 pm', '9:00 pm'],
      ],
      ['2026-12-22', 'Tue, 22 Dec', ['11:00 pm', '11:30 pm']],
      ['2026-12-23', 'Wed, 23 Dec', ['12:00 am']],
    ]);
  });

  it('offers lengths within the charger limits and the free window', () => {
    expect(lengthOptions(slots, Date.parse('2026-12-21T12:30:00Z'))).toEqual([60, 90, 120]);
    expect(lengthOptions(slots, Date.parse('2026-12-21T15:00:00Z'))).toEqual([60, 90]);
    expect(lengthOptions(slots, Date.parse('2026-12-22T18:00:00Z'))).toEqual([60, 90]);
    expect(lengthOptions(slots, Date.parse('2026-12-21T17:00:00Z'))).toEqual([]);
  });
});
