import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from './api';

export const adminKeys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  users: (q: string) => ['admin', 'users', q] as const,
  chargers: (q: string) => ['admin', 'chargers', q] as const,
  reports: (all: boolean) => ['admin', 'reports', all] as const,
  audit: ['admin', 'audit'] as const,
};

export const useAdminStats = () => useQuery({ queryKey: adminKeys.stats, queryFn: adminApi.stats });
export const useAdminUsers = (q: string) =>
  useQuery({ queryKey: adminKeys.users(q), queryFn: () => adminApi.users(q) });
export const useAdminChargers = (q: string) =>
  useQuery({ queryKey: adminKeys.chargers(q), queryFn: () => adminApi.chargers(q) });
export const useAdminReports = (all: boolean) =>
  useQuery({ queryKey: adminKeys.reports(all), queryFn: () => adminApi.reports(all) });
export const useAuditLogs = () =>
  useQuery({ queryKey: adminKeys.audit, queryFn: adminApi.auditLogs });

/** Any admin change: afterwards every admin list is fetched again (counts, lists, audit log). */
export function useAdminAction<T>(action: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
}
