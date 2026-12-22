/**
 * Turn-by-turn directions in the phone's own maps app. Both links open the app when it is
 * installed and the website otherwise; neither needs an API key. The coordinates are the
 * only thing sent, and only when the user taps the link.
 */
const point = (latitude: number, longitude: number) =>
  `${latitude.toFixed(6)},${longitude.toFixed(6)}`;

export const googleDirectionsUrl = (latitude: number, longitude: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${point(latitude, longitude)}`;

export const appleDirectionsUrl = (latitude: number, longitude: number) =>
  `https://maps.apple.com/?daddr=${point(latitude, longitude)}`;

/** iPhone and iPad (iPadOS reports itself as a Mac with touch). */
export const prefersAppleMaps = () =>
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
