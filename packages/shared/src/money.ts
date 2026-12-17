/**
 * Money helpers. All amounts are stored and computed as integer paise (ADR-08):
 * floats cannot represent money exactly, integers can.
 */

/** Converts rupees (possibly fractional, e.g. 12.5) to integer paise, rounding half away from zero. */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) {
    throw new RangeError(`Invalid rupee amount: ${rupees}`);
  }
  // 1.005 * 100 is 100.49999999999999 in binary floating point. Trimming to 15 significant
  // digits first removes that representation error, so 1.005 rupees -> 101 paise, not 100.
  const cents = Number((Math.abs(rupees) * 100).toPrecision(15));
  const paise = Math.sign(rupees) * Math.round(cents);
  return paise === 0 ? 0 : paise; // normalise -0
}

/** Converts integer paise to rupees as a number (for display maths only, never for storage). */
export function paiseToRupees(paise: number): number {
  assertPaise(paise);
  return paise / 100;
}

const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const inrFractional = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats integer paise as Indian rupees, e.g. 3000000 -> "₹30,000", 1250 -> "₹12.50". */
export function formatPaise(paise: number): string {
  assertPaise(paise);
  return (paise % 100 === 0 ? inrWhole : inrFractional).format(paise / 100);
}

function assertPaise(paise: number): void {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(`Paise must be a safe integer, got ${paise}`);
  }
}
