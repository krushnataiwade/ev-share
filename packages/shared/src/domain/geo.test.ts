import { describe, expect, it } from 'vitest';
import {
  boundingBox,
  APPROX_OFFSET_MAX_M,
  APPROX_OFFSET_MIN_M,
  approximateLocation,
  destinationPoint,
  haversineMeters,
} from './geo';

const pune = { latitude: 18.5204, longitude: 73.8567 };
const mumbai = { latitude: 19.076, longitude: 72.8777 };

describe('haversineMeters', () => {
  it('matches the known Pune–Mumbai great-circle distance (~120 km)', () => {
    expect(haversineMeters(pune, mumbai) / 1000).toBeCloseTo(120.3, 0);
  });

  it('is zero for the same point and symmetric', () => {
    expect(haversineMeters(pune, pune)).toBe(0);
    expect(haversineMeters(pune, mumbai)).toBeCloseTo(haversineMeters(mumbai, pune), 6);
  });
});

describe('destinationPoint', () => {
  it('moves the requested distance', () => {
    const north = destinationPoint(pune, 1000, 0);
    expect(north.latitude).toBeGreaterThan(pune.latitude);
    expect(haversineMeters(pune, north)).toBeCloseTo(1000, 3);
  });

  it('wraps longitude across the antimeridian', () => {
    const east = destinationPoint({ latitude: 0, longitude: 179.999 }, 1000, Math.PI / 2);
    expect(east.longitude).toBeLessThan(-179);
  });
});

describe('approximateLocation', () => {
  it('always lands 100–300 m away (within rounding), in every direction', () => {
    for (let i = 0; i < 500; i++) {
      const approx = approximateLocation(pune);
      const distance = haversineMeters(pune, approx);
      expect(distance).toBeGreaterThanOrEqual(APPROX_OFFSET_MIN_M - 0.2);
      expect(distance).toBeLessThanOrEqual(APPROX_OFFSET_MAX_M + 0.2);
    }
  });

  it('covers the extremes of the random range', () => {
    const near = approximateLocation(pune, () => 0);
    const far = approximateLocation(pune, () => 0.999999);
    expect(haversineMeters(pune, near)).toBeCloseTo(APPROX_OFFSET_MIN_M, 0);
    expect(haversineMeters(pune, far)).toBeCloseTo(APPROX_OFFSET_MAX_M, 0);
  });

  it('rounds to 6 decimals, matching Decimal(9,6) columns', () => {
    const approx = approximateLocation(pune);
    expect(approx.latitude).toBe(Number(approx.latitude.toFixed(6)));
    expect(approx.longitude).toBe(Number(approx.longitude.toFixed(6)));
  });

  it('does not repeat between calls', () => {
    expect(approximateLocation(pune)).not.toEqual(approximateLocation(pune));
  });
});

describe('boundingBox', () => {
  it('contains every point of the circle, on all sides, and not much more', () => {
    const pune = { latitude: 18.5204, longitude: 73.8567 };
    const box = boundingBox(pune, 10_000);
    for (let bearing = 0; bearing < 360; bearing += 15) {
      const edge = destinationPoint(pune, 9_999, (bearing * Math.PI) / 180);
      expect(edge.latitude).toBeGreaterThanOrEqual(box.minLatitude);
      expect(edge.latitude).toBeLessThanOrEqual(box.maxLatitude);
      expect(edge.longitude).toBeGreaterThanOrEqual(box.minLongitude);
      expect(edge.longitude).toBeLessThanOrEqual(box.maxLongitude);
    }
    // The box's half-height is the radius itself.
    const north = { latitude: box.maxLatitude, longitude: pune.longitude };
    expect(haversineMeters(pune, north)).toBeCloseTo(10_000, -1);
  });
});
