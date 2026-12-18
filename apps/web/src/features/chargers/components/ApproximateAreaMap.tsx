import 'leaflet/dist/leaflet.css';
import { APPROX_OFFSET_MAX_M } from '@ev-share/shared';
import { Circle, MapContainer, TileLayer } from 'react-leaflet';
import { TILE_ATTRIBUTION, TILE_URL } from '@/lib/map';

/**
 * Where a charger roughly is: a circle around its public, approximate point (ADR-12). The
 * real spot is somewhere within it; no pin is drawn, so nothing suggests a precise location.
 */
export function ApproximateAreaMap({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  return (
    <MapContainer
      center={[latitude, longitude]}
      zoom={15}
      scrollWheelZoom={false}
      className="h-64 w-full"
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
      <Circle
        center={[latitude, longitude]}
        radius={APPROX_OFFSET_MAX_M}
        pathOptions={{ color: 'oklch(0.511 0.096 186.391)', weight: 2, fillOpacity: 0.15 }}
        interactive={false}
      />
    </MapContainer>
  );
}
