import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, TileLayer } from 'react-leaflet';
import { pinIcon, STREET_ZOOM, TILE_ATTRIBUTION, TILE_URL } from '@/lib/map';

/** The charger's exact spot, shown only once a booking is confirmed (ADR-12). */
export default function ExactSpotMap({
  latitude,
  longitude,
  label,
}: {
  latitude: number;
  longitude: number;
  label: string;
}) {
  return (
    <MapContainer
      center={[latitude, longitude]}
      zoom={STREET_ZOOM}
      scrollWheelZoom={false}
      className="h-56 w-full"
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
      <Marker
        position={[latitude, longitude]}
        icon={pinIcon}
        title={label}
        alt={label}
        keyboard={false}
      />
    </MapContainer>
  );
}
