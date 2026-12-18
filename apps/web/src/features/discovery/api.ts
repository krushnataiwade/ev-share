import type { ChargerSearchQuery, ChargerSummaryDto, GeocodeResult } from '@ev-share/shared';
import { apiPage, apiRequest } from '@/lib/api';

/** Builds a query string, leaving out unset values. */
function toQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return query.toString();
}

/** Both endpoints are public: no token is sent, so a stale session never gets in the way. */
export const discoveryApi = {
  search: (query: ChargerSearchQuery) =>
    apiPage<ChargerSummaryDto[]>(`/chargers/search?${toQuery({ ...query })}`, { auth: false }),
  geocode: (q: string) =>
    apiRequest<GeocodeResult[]>(`/geocode?${toQuery({ q })}`, { auth: false }),
};
