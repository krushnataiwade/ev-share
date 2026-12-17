import 'leaflet/dist/leaflet.css';
import type { LatLngTuple, Marker as LeafletMarker } from 'leaflet';
import { Crosshair, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { Button } from '@/components/ui/button';
import {
  INDIA_CENTER,
  INDIA_ZOOM,
  pinIcon,
  round6,
  STREET_ZOOM,
  TILE_ATTRIBUTION,
  TILE_URL,
} from '@/lib/map';

export interface LatLng {
  latitude: number;
  longitude: number;
}

interface LocationPickerProps {
  value: LatLng | null;
  onChange: (value: LatLng) => void;
}

/** A click drops the pin; from a zoomed-out view it also zooms in so the pin can be fine-tuned. */
function ClickToPlace({ onPick }: { onPick: (value: LatLng) => void }) {
  const map = useMapEvents({
    click: (event) => {
      onPick({ latitude: event.latlng.lat, longitude: event.latlng.lng });
      if (map.getZoom() < STREET_ZOOM - 2) map.setView(event.latlng, STREET_ZOOM);
    },
  });
  return null;
}

/** Moves the view when the pin is set from outside the map (typed coordinates, GPS). */
function FollowPin({ position }: { position: LatLngTuple | null }) {
  const map = useMap();
  const [lat, lng] = position ?? [];
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    if (!map.getBounds().contains([lat, lng])) {
      map.setView([lat, lng], Math.max(map.getZoom(), STREET_ZOOM));
    }
  }, [map, lat, lng]);
  return null;
}

/**
 * Pick the exact charger location: click or drag the pin, or use the device location.
 * This exact point stays private; the public sees an approximate one (ADR-12).
 */
export function LocationPicker({ value, onChange }: LocationPickerProps) {
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const position: LatLngTuple | null = value ? [value.latitude, value.longitude] : null;
  const pick = (next: LatLng) =>
    onChange({ latitude: round6(next.latitude), longitude: round6(next.longitude) });

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocateError('This browser cannot share your location. Click the map instead.');
      return;
    }
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setLocating(false);
        pick({ latitude: result.coords.latitude, longitude: result.coords.longitude });
      },
      () => {
        setLocating(false);
        setLocateError('Could not get your location. Click the map to place the pin instead.');
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-lg border">
        <MapContainer
          center={position ?? INDIA_CENTER}
          zoom={position ? STREET_ZOOM : INDIA_ZOOM}
          className="h-72 w-full sm:h-80"
          scrollWheelZoom={false}
        >
          <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
          <ClickToPlace onPick={pick} />
          <FollowPin position={position} />
          {position && (
            <Marker
              position={position}
              icon={pinIcon}
              draggable
              keyboard={false}
              eventHandlers={{
                dragend: (event) => {
                  const { lat, lng } = (event.target as LeafletMarker).getLatLng();
                  pick({ latitude: lat, longitude: lng });
                },
              }}
            />
          )}
        </MapContainer>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={useMyLocation}
          disabled={locating}
        >
          {locating ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair aria-hidden="true" />
          )}
          Use my current location
        </Button>
        <p className="text-xs text-muted-foreground">
          {position
            ? 'Drag the pin to adjust it.'
            : 'Click roughly where the charger is, then fine-tune the pin.'}
        </p>
      </div>
      {locateError && <p className="text-xs text-destructive">{locateError}</p>}
    </div>
  );
}
