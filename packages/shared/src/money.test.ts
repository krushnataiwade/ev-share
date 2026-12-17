import { describe, expect, it } from 'vitest';
import { formatPaise, paiseToRupees, rupeesToPaise } from './money';

describe('rupeesToPaise', () => {
  it('converts whole and fractional rupees', () => {
    expect(rupeesToPaise(15)).toBe(1500);
    expect(rupeesToPaise(12.5)).toBe(1250);
    expect(rupeesToPaise(0)).toBe(0);
  });

  it('is not fooled by binary floating point representation', () => {
    expect(rupeesToPaise(1.005)).toBe(101);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise(12345.675)).toBe(1234568);
  });

  it('rounds negatives symmetrically and never returns -0', () => {
    expect(rupeesToPaise(-1.005)).toBe(-101);
    expect(Object.is(rupeesToPaise(-0.001), 0)).toBe(true);
  });

  it('rejects non-finite input', () => {
    expect(() => rupeesToPaise(Number.NaN)).toThrow(RangeError);
    expect(() => rupeesToPaise(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('paiseToRupees', () => {
  it('converts integer paise to rupees', () => {
    expect(paiseToRupees(30000)).toBe(300);
    expect(paiseToRupees(1250)).toBe(12.5);
  });

  it('rejects non-integer paise', () => {
    expect(() => paiseToRupees(12.5)).toThrow(RangeError);
  });
});

describe('formatPaise', () => {
  it('formats with the rupee sign and Indian digit grouping', () => {
    expect(formatPaise(30000)).toBe('₹300');
    expect(formatPaise(1250)).toBe('₹12.50');
    expect(formatPaise(1_00_00_000)).toBe('₹1,00,000');
  });
});
