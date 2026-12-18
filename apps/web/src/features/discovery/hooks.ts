import type { ChargerSearchQuery } from '@ev-share/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { discoveryApi } from './api';

/** Results for a search; the previous page stays on screen while the next one loads. */
export function useChargerSearch(query: ChargerSearchQuery | null) {
  return useQuery({
    queryKey: ['chargers', 'search', query],
    queryFn: () => discoveryApi.search(query!),
    enabled: query !== null,
    placeholderData: keepPreviousData,
  });
}

/** Place suggestions while typing: waits for a pause, needs 3 characters, caches answers. */
export function usePlaceSuggestions(text: string) {
  const q = useDebouncedValue(text.trim(), 400);
  return useQuery({
    queryKey: ['geocode', q.toLowerCase()],
    queryFn: () => discoveryApi.geocode(q),
    enabled: q.length >= 3,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
}
