import { divIcon, type LatLngTuple } from 'leaflet';

export const TILE_URL =
  import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** Required by the OpenStreetMap tile usage policy. */
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** Whole of India, for a map with nothing on it yet. */
export const INDIA_CENTER: LatLngTuple = [22.5, 79];
export const INDIA_ZOOM = 5;
export const STREET_ZOOM = 16;

/**
 * Teal map pin drawn inline. Leaflet's default marker loads PNGs by relative URL, which
 * bundlers break; an SVG div icon avoids that and matches the design tokens.
 */
const pin = (fill: string, scale: number) => {
  const width = Math.round(32 * scale);
  const height = Math.round(40 * scale);
  return divIcon({
    className: '',
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    popupAnchor: [0, -height + 4],
    html: `<svg width="${width}" height="${height}" viewBox="0 0 32 40" aria-hidden="true"><path d="M16 39s13-13.6 13-23A13 13 0 0 0 3 16c0 9.4 13 23 13 23z" fill="${fill}" stroke="white" stroke-width="2"/><circle cx="16" cy="16" r="5" fill="white"/></svg>`,
  });
};

export const pinIcon = pin('oklch(0.511 0.096 186.391)', 1);
/** The pin of the listing under the pointer or keyboard focus in the result list. */
export const pinIconActive = pin('oklch(0.38 0.08 186)', 1.25);

/** Six decimals (~0.1 m), the precision of the database columns. */
export const round6 = (value: number) => Math.round(value * 1e6) / 1e6;
