import { describe, expect, it } from 'vitest';
import { formatDuration, formatMinutes, formatPrice, formatWindow } from './format';

describe('charger formatting', () => {
  it.each([
    [0, '12:00 AM'],
    [30, '12:30 AM'],
    [12 * 60, '12:00 PM'],
    [18 * 60, '6:00 PM'],
    [23 * 60 + 30, '11:30 PM'],
    [24 * 60, 'midnight'],
  ])('formatMinutes(%i) → %s', (minutes, expected) => {
    expect(formatMinutes(minutes)).toBe(expected);
  });

  it('formats windows, durations and prices', () => {
    expect(formatWindow(18 * 60, 22 * 60)).toBe('6:00 PM – 10:00 PM');
    expect(formatDuration(30)).toBe('30 min');
    expect(formatDuration(90)).toBe('1 h 30 min');
    expect(formatDuration(480)).toBe('8 h');
    expect(formatPrice(9000, 'PER_HOUR')).toBe('₹90 / hour');
    expect(formatPrice(1850, 'PER_KWH')).toBe('₹18.50 / kWh');
    expect(formatPrice(0, 'PER_HOUR')).toBe('Free');
  });
});
