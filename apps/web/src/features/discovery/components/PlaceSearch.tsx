import type { GeocodeResult } from '@ev-share/shared';
import { Crosshair, Loader2, MapPin, Search } from 'lucide-react';
import { type KeyboardEvent, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePlaceSuggestions } from '../hooks';

interface PlaceSearchProps {
  /** The place currently searched around, shown in the box. */
  current: string;
  onSelect: (place: GeocodeResult) => void;
}

/** Address search (a combobox over the geocoder) plus "use my location". */
export function PlaceSearch({ current, onSelect }: PlaceSearchProps) {
  const listId = useId();
  const [text, setText] = useState(current);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const suggestions = usePlaceSuggestions(open ? text : '');
  const places = suggestions.data ?? [];
  const showList = open && text.trim().length >= 3;

  const choose = (place: GeocodeResult) => {
    setText(place.label);
    setOpen(false);
    setActive(-1);
    onSelect(place);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (places.length === 0) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => (index + step + places.length) % places.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const place = places[active] ?? places[0];
      if (place) choose(place);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  };

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocateError('This browser cannot share your location. Search for a place instead.');
      return;
    }
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        choose({ label: 'Your location', latitude: coords.latitude, longitude: coords.longitude });
      },
      () => {
        setLocating(false);
        setLocateError('Could not get your location. Search for a place instead.');
      },
      { timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            role="combobox"
            aria-label="Search near a place"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listId}
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            placeholder="Area, locality or city, e.g. Baner, Pune"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            className="h-11 pl-9 text-base"
            autoComplete="off"
          />
          {showList && (
            <ul
              id={listId}
              role="listbox"
              aria-label="Places"
              className="absolute inset-x-0 top-full z-[1000] mt-1 overflow-hidden rounded-lg border bg-popover py-1 shadow-lg"
            >
              {suggestions.isFetching && places.length === 0 && (
                <li className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Searching…
                </li>
              )}
              {suggestions.isError && (
                <li className="px-3 py-2 text-sm text-destructive">
                  Address search is unavailable right now. Try a city below or your location.
                </li>
              )}
              {suggestions.isSuccess && places.length === 0 && !suggestions.isFetching && (
                <li className="px-3 py-2 text-sm text-muted-foreground">No places found.</li>
              )}
              {places.map((place, index) => (
                <li
                  key={`${place.label}-${place.latitude}`}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  // mousedown, not click: it fires before the input loses focus and closes the list.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    choose(place);
                  }}
                  className="flex cursor-pointer items-start gap-2 px-3 py-2 text-sm aria-selected:bg-accent hover:bg-accent"
                >
                  <MapPin
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {place.label}
                </li>
              ))}
            </ul>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={useMyLocation}
          disabled={locating}
        >
          {locating ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair aria-hidden="true" />
          )}
          Use my location
        </Button>
      </div>
      {locateError && <p className="text-sm text-destructive">{locateError}</p>}
    </div>
  );
}
