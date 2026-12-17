import { useQuery } from '@tanstack/react-query';
import { fetchHealth } from './api';

/** API + database health, refreshed every 30 s. */
export function useHealth() {
  return useQuery({
    queryKey: ['system', 'health'],
    queryFn: fetchHealth,
    refetchInterval: 30_000,
    retry: false,
  });
}
