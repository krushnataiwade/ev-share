import 'leaflet/dist/leaflet.css';
import { type ChargerSummaryDto, formatPaise } from '@ev-share/shared';
import { latLng } from 'leaflet';
import { useEffect } from 'react';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import { Link } from 'react-router';
import { formatPrice } from '@/features/chargers/format';
import { pinIcon, pinIconActive, TILE_ATTRIBUTION, TILE_URL } from '@/lib/map';

interface ResultsMapProps {
  center: { latitude: number; longitude: number };
  radiusKm: number;
  chargers: ChargerSummaryDto[];
  highlighted: string | null;
  onHover: (id: string | null) => void;
}

/** Fits the view to the search circle whenever the search point or distance changes. */
function FitToSearch({
  latitude,
  longitude,
  radiusKm,
}: {
  latitude: number;
  longitude: number;
  radiusKm: number;
}) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(latLng(latitude, longitude).toBounds(radiusKm * 2000), { padding: [16, 16] });
  }, [map, latitude, longitude, radiusKm]);
  return null;
}

/** Search results on a map. Pins mark each listing's approximate area, never the exact spot. */
export function ResultsMap({ center, radiusKm, chargers, highlighted, onHover }: ResultsMapProps) {
  const position: [number, number] = [center.latitude, center.longitude];
  return (
    <MapContainer center={position} zoom={12} className="size-full" scrollWheelZoom>
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
      <FitToSearch latitude={center.latitude} longitude={center.longitude} radiusKm={radiusKm} />
      <Circle
        center={position}
        radius={radiusKm * 1000}
        pathOptions={{ color: 'oklch(0.511 0.096 186.391)', weight: 1, fillOpacity: 0.04 }}
        interactive={false}
      />
      <CircleMarker
        center={position}
        radius={6}
        pathOptions={{
          color: 'white',
          weight: 2,
          fillColor: 'oklch(0.55 0.2 260)',
          fillOpacity: 1,
        }}
        interactive={false}
      />
      {chargers.map((charger) => (
        <Marker
          key={charger.id}
          position={[charger.approxLatitude, charger.approxLongitude]}
          icon={charger.id === highlighted ? pinIconActive : pinIcon}
          zIndexOffset={charger.id === highlighted ? 1000 : 0}
          title={charger.title}
          alt={charger.title}
          eventHandlers={{ mouseover: () => onHover(charger.id), mouseout: () => onHover(null) }}
        >
          <Popup>
            <span className="flex flex-col gap-1">
              <Link to={`/chargers/${charger.id}`} className="font-medium">
                {charger.title}
              </Link>
              <span>
                {charger.chargerType} {charger.powerKw} kW ·{' '}
                {formatPrice(charger.priceAmount, charger.pricingModel)}
                {charger.pricingModel === 'PER_KWH' &&
                  charger.priceAmount > 0 &&
                  ` (about ${formatPaise(charger.estimatedHourlyCostPaise)}/hour)`}
              </span>
              <span className="text-xs opacity-75">
                Approximate area
                {charger.distanceKm !== null && ` · ${charger.distanceKm.toFixed(1)} km away`}
              </span>
            </span>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
