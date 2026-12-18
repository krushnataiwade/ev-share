import { describe, expect, it } from 'vitest';
import { accessFailureSchema, checkInSchema, startSessionSchema } from './sessions';

const token = 'AbCdEfGhIjKlMnOpQrSt_-';

describe('checkInSchema', () => {
  it('takes the QR token or the 6-digit code, not both or neither', () => {
    expect(checkInSchema.parse({ token })).toEqual({ token });
    expect(checkInSchema.parse({ code: ' 042917 ' })).toEqual({ code: '042917' });
    expect(checkInSchema.safeParse({ token, code: '042917' }).success).toBe(false);
    expect(checkInSchema.safeParse({}).success).toBe(false);
    expect(checkInSchema.safeParse({ code: '42917' }).success).toBe(false);
    expect(checkInSchema.safeParse({ token: 'short' }).success).toBe(false);
  });
});

describe('startSessionSchema', () => {
  it('defaults to real-time speed and allows energy-only sessions', () => {
    expect(startSessionSchema.parse({})).toEqual({ simulationSpeed: 1 });
    expect(
      startSessionSchema.parse({ startSocPct: 20, targetSocPct: 80, simulationSpeed: 60 }),
    ).toEqual({ startSocPct: 20, targetSocPct: 80, simulationSpeed: 60 });
  });

  it('rejects other speeds, half-filled levels and a target below the start', () => {
    expect(startSessionSchema.safeParse({ simulationSpeed: 5 }).success).toBe(false);
    const half = startSessionSchema.safeParse({ startSocPct: 20 });
    expect(half.success).toBe(false);
    expect(half.error?.issues[0]?.path).toEqual(['targetSocPct']);
    expect(startSessionSchema.safeParse({ startSocPct: 80, targetSocPct: 80 }).success).toBe(false);
    expect(startSessionSchema.safeParse({ startSocPct: 20.5, targetSocPct: 80 }).success).toBe(
      false,
    );
  });
});

describe('accessFailureSchema', () => {
  it('needs a short explanation for the host', () => {
    expect(accessFailureSchema.parse({ note: '  Gate was locked  ' })).toEqual({
      note: 'Gate was locked',
    });
    expect(accessFailureSchema.safeParse({ note: 'no' }).success).toBe(false);
    expect(accessFailureSchema.safeParse({}).success).toBe(false);
  });
});
