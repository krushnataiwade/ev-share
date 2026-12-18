/** Small, dependency-free geodesy helpers (spherical Earth; error well under 0.5 %). */

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Mean Earth radius (IUGG). */
export const EARTH_RADIUS_M = 6_371_008.8;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Great-circle distance in metres. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The point `distanceM` metres from `origin` in direction `bearingRad` (0 = north, clockwise). */
export function destinationPoint(origin: LatLng, distanceM: number, bearingRad: number): LatLng {
  const angular = distanceM / EARTH_RADIUS_M;
  const lat1 = toRad(origin.latitude);
  const lng1 = toRad(origin.longitude);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearingRad),
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );
  // Normalise longitude to −180…180.
  return { latitude: toDeg(lat2), longitude: ((toDeg(lng2) + 540) % 360) - 180 };
}

/** Public listings are shifted by this much from the real spot (ADR-12). */
export const APPROX_OFFSET_MIN_M = 100;
export const APPROX_OFFSET_MAX_M = 300;

/** Uniform random number in [0, 1) from the platform's cryptographic generator. */
export function secureRandom(): number {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return value / 2 ** 32;
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

/**
 * A point 100–300 m from the exact location in a random direction, rounded to the
 * database's 6 decimals. The caller stores it once and reuses it, so repeated requests
 * cannot be averaged back to the real address; a fresh one is drawn only when the exact
 * location changes.
 */
export function approximateLocation(exact: LatLng, random: () => number = secureRandom): LatLng {
  const distance = APPROX_OFFSET_MIN_M + random() * (APPROX_OFFSET_MAX_M - APPROX_OFFSET_MIN_M);
  const point = destinationPoint(exact, distance, random() * 2 * Math.PI);
  return { latitude: round6(point.latitude), longitude: round6(point.longitude) };
}

export interface BoundingBox {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

/**
 * A latitude/longitude box that contains every point within `radiusM` of `center`. It is
 * slightly larger than the circle, so it is a cheap index filter before the exact distance.
 */
export function boundingBox(center: LatLng, radiusM: number): BoundingBox {
  const dLat = toDeg(radiusM / EARTH_RADIUS_M);
  const cosLat = Math.max(Math.cos(toRad(center.latitude)), 0.01);
  const dLng = Math.min(180, dLat / cosLat);
  return {
    minLatitude: Math.max(-90, center.latitude - dLat),
    maxLatitude: Math.min(90, center.latitude + dLat),
    minLongitude: center.longitude - dLng,
    maxLongitude: center.longitude + dLng,
  };
}
