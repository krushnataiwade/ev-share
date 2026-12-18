import { describe, expect, it } from 'vitest';
import { checkInWindow, DEFAULT_BOOKING_POLICY } from './booking/policy';
import { sessionAmountPaise, simulateSession } from './simulation';

const start = new Date('2026-12-21T12:00:00Z');
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);

describe('simulateSession', () => {
  // A Vida VX2 Plus-like scooter: 3.4 kWh, 580 W charger, 20 % → 80 %.
  const scooter = {
    startedAt: start,
    bookingEndAt: at(240),
    speed: 1,
    powerKw: 0.58,
    efficiency: 0.9,
    battery: { capacityKwh: 3.4, startSocPct: 20, targetSocPct: 80 },
  };

  it('charges at full power below the taper point', () => {
    const progress = simulateSession(scooter, at(60));
    expect(progress).toMatchObject({
      simulatedMinutes: 60,
      energyToBatteryKwh: 0.522,
      energyFromGridKwh: 0.58,
      socPct: 35.4,
      finishReason: 'TARGET_REACHED',
      finished: false,
    });
    // 2.04 kWh at 0.522 kWh per hour = 3.908 h.
    expect(progress.finishesAt.getTime()).toBe(start.getTime() + Math.round(3.9080459 * 3_600_000));
  });

  it('runs the same simulated hour in one real minute at 60×', () => {
    const fast = simulateSession({ ...scooter, speed: 60 }, at(1));
    expect(fast.simulatedMinutes).toBe(60);
    expect(fast.socPct).toBe(35.4);
  });

  it('stops at the target', () => {
    const done = simulateSession(scooter, at(239));
    expect(done).toMatchObject({ socPct: 80, energyToBatteryKwh: 2.04, finished: true });
  });

  it('halves the power above 80 %', () => {
    const params = {
      ...scooter,
      powerKw: 2,
      efficiency: 1,
      battery: { capacityKwh: 10, startSocPct: 70, targetSocPct: 90 },
    };
    // 1 kWh at 2 kW (0.5 h), then 1 kWh at 1 kW (1 h).
    expect(simulateSession(params, at(60))).toMatchObject({ energyToBatteryKwh: 1.5, socPct: 85 });
    expect(simulateSession(params, at(90))).toMatchObject({ socPct: 90, finished: true });
    expect(simulateSession(params, at(89)).finished).toBe(false);
  });

  it('without battery details reports energy only and ends with the booked time', () => {
    const progress = simulateSession(
      { ...scooter, powerKw: 7.4, battery: null, bookingEndAt: at(120), speed: 10 },
      at(20),
    );
    expect(progress).toMatchObject({
      simulatedMinutes: 120,
      energyToBatteryKwh: 13.32,
      energyFromGridKwh: 14.8,
      socPct: null,
      finishReason: 'BOOKING_ENDED',
      finished: true,
    });
    expect(progress.finishesAt).toEqual(at(12));
  });

  it('shows nothing before the start and rejects impossible inputs', () => {
    expect(simulateSession(scooter, at(-5))).toMatchObject({
      simulatedMinutes: 0,
      energyToBatteryKwh: 0,
      socPct: 20,
    });
    expect(() => simulateSession({ ...scooter, speed: 0 }, at(1))).toThrow(RangeError);
    expect(() => simulateSession({ ...scooter, efficiency: 1.2 }, at(1))).toThrow(RangeError);
  });

  it('prices per hour by the booking and per kWh by the simulated energy', () => {
    expect(sessionAmountPaise('PER_HOUR', 1500, 14.8, 6000)).toBe(6000);
    expect(sessionAmountPaise('PER_KWH', 1500, 14.8, 6000)).toBe(22200);
  });
});

describe('checkInWindow', () => {
  it('opens 15 minutes before the start and closes when the grace period ends', () => {
    expect(checkInWindow(start, DEFAULT_BOOKING_POLICY)).toEqual({
      opensAt: at(-15),
      closesAt: at(15),
    });
  });
});
