import { chargerSearchQuerySchema, type GeocodeResult } from '@ev-share/shared';
import { ChevronLeft, ChevronRight, Info, Loader2, SearchX } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { FormError } from '@/components/form';
import { Button } from '@/components/ui/button';
import { PlaceSearch } from '../components/PlaceSearch';
import { ResultCard } from '../components/ResultCard';
import { ResultsMap } from '../components/ResultsMap';
import { type FilterKey, SearchFilters } from '../components/SearchFilters';
import { useChargerSearch } from '../hooks';

/** One tap to a city centre, without waiting for address search. */
const CITIES: GeocodeResult[] = [
  { label: 'Pune', latitude: 18.5204, longitude: 73.8567 },
  { label: 'Mumbai', latitude: 19.076, longitude: 72.8777 },
  { label: 'Bengaluru', latitude: 12.9716, longitude: 77.5946 },
  { label: 'Delhi', latitude: 28.6139, longitude: 77.209 },
  { label: 'Hyderabad', latitude: 17.385, longitude: 78.4867 },
  { label: 'Chennai', latitude: 13.0827, longitude: 80.2707 },
];

const round5 = (value: number) => String(Math.round(value * 1e5) / 1e5);

/**
 * Discovery: search around a place, filter, and see results as a list and on a map.
 * The search lives in the URL, so it can be shared, bookmarked and walked back through.
 */
export function FindChargersPage() {
  const [params, setParams] = useSearchParams();
  const parsed = chargerSearchQuerySchema.safeParse(Object.fromEntries(params));
  const query = params.has('lat') && parsed.success ? parsed.data : null;
  const place = params.get('place') ?? '';
  const results = useChargerSearch(query);
  const [highlighted, setHighlighted] = useState<string | null>(null);

  const searchAround = (target: GeocodeResult) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('lat', round5(target.latitude));
      next.set('lng', round5(target.longitude));
      next.set('place', target.label);
      if (!next.has('sort')) next.set('sort', 'best');
      next.delete('page');
      return next;
    });

  const setFilter = (key: FilterKey, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete('page');
        return next;
      },
      { replace: true },
    );

  const goToPage = (page: number) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('page', String(page));
      return next;
    });

  const items = results.data?.data ?? [];
  const meta = results.data?.meta;
  const lastPage = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Find a charger</h1>
        <p className="text-sm text-muted-foreground">
          Private chargers at homes, housing societies and small businesses near you.
        </p>
      </div>

      <PlaceSearch key={place} current={place} onSelect={searchAround} />

      {!query && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">Or start with a city:</p>
          <div className="flex flex-wrap gap-2">
            {CITIES.map((city) => (
              <Button
                key={city.label}
                variant="outline"
                size="sm"
                onClick={() => searchAround(city)}
              >
                {city.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {query && (
        <>
          <SearchFilters query={query} onChange={setFilter} />

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="h-72 overflow-hidden rounded-lg border lg:sticky lg:top-4 lg:order-2 lg:h-[calc(100dvh-8rem)]">
              <ResultsMap
                center={{ latitude: query.lat, longitude: query.lng }}
                radiusKm={query.radiusKm}
                chargers={items}
                highlighted={highlighted}
                onHover={setHighlighted}
              />
            </div>

            <section aria-labelledby="results-heading" className="flex flex-col gap-3 lg:order-1">
              <div className="flex items-center justify-between gap-3">
                <h2 id="results-heading" className="text-sm font-medium" aria-live="polite">
                  {results.isPending
                    ? 'Searching…'
                    : meta
                      ? `${meta.total} ${meta.total === 1 ? 'charger' : 'chargers'} within ${query.radiusKm} km${place ? ` of ${place}` : ''}`
                      : 'Results'}
                </h2>
                {results.isFetching && !results.isPending && (
                  <Loader2
                    className="size-4 animate-spin text-muted-foreground"
                    aria-label="Updating"
                  />
                )}
              </div>

              <p className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                Pins and distances use each listing&apos;s approximate area. The exact address is
                shared once a booking is confirmed.
              </p>

              <FormError error={results.error} title="Could not search right now" />

              {results.isSuccess && items.length === 0 && (
                <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
                  <SearchX className="size-7 text-muted-foreground" aria-hidden="true" />
                  <p className="font-medium">No chargers here yet</p>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Try a larger distance or fewer filters. EV Share is new, so listings are still
                    growing.
                  </p>
                </div>
              )}

              {items.length > 0 && (
                <ul className="flex flex-col gap-3">
                  {items.map((charger) => (
                    <ResultCard
                      key={charger.id}
                      charger={charger}
                      highlighted={charger.id === highlighted}
                      onHover={setHighlighted}
                    />
                  ))}
                </ul>
              )}

              {meta && lastPage > 1 && (
                <nav
                  aria-label="Result pages"
                  className="flex items-center justify-between gap-3 pt-2"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={query.page <= 1}
                    onClick={() => goToPage(query.page - 1)}
                  >
                    <ChevronLeft aria-hidden="true" />
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {query.page} of {lastPage}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={query.page >= lastPage}
                    onClick={() => goToPage(query.page + 1)}
                  >
                    Next
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </nav>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
