import type {
  AdminChargerDto,
  AdminChargerStatusInput,
  AdminReportDto,
  AdminReportUpdateInput,
  AdminReviewStatusInput,
  AdminStatsDto,
  AdminUserDto,
  AdminUserStatusInput,
  AuditLogDto,
} from '@ev-share/shared';
import { apiRequest } from '@/lib/api';

const patch = (body: unknown): RequestInit => ({ method: 'PATCH', body: JSON.stringify(body) });
const search = (q: string) => (q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '');

export const adminApi = {
  stats: () => apiRequest<AdminStatsDto>('/admin/stats'),
  users: (q: string) => apiRequest<AdminUserDto[]>(`/admin/users${search(q)}`),
  chargers: (q: string) => apiRequest<AdminChargerDto[]>(`/admin/chargers${search(q)}`),
  reports: (all: boolean) =>
    apiRequest<AdminReportDto[]>(`/admin/reports${all ? '?status=all' : ''}`),
  auditLogs: () => apiRequest<AuditLogDto[]>('/admin/audit-logs'),
  setUserStatus: (id: string, input: AdminUserStatusInput) =>
    apiRequest<void>(`/admin/users/${id}/status`, patch(input)),
  setChargerStatus: (id: string, input: AdminChargerStatusInput) =>
    apiRequest<void>(`/admin/chargers/${id}/status`, patch(input)),
  updateReport: (id: string, input: AdminReportUpdateInput) =>
    apiRequest<void>(`/admin/reports/${id}`, patch(input)),
  setReviewStatus: (id: string, input: AdminReviewStatusInput) =>
    apiRequest<void>(`/admin/reviews/${id}/status`, patch(input)),
};
