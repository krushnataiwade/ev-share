import type {
  AvailabilityRule,
  ChargerDto,
  CreateChargerInput,
  LoadGuard,
  UpdateChargerInput,
} from '@ev-share/shared';
import { apiRequest } from '@/lib/api';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body !== undefined && { body: JSON.stringify(body) }),
});

export const chargersApi = {
  get: (id: string) => apiRequest<ChargerDto>(`/chargers/${id}`),
  create: (input: CreateChargerInput) => apiRequest<ChargerDto>('/chargers', json('POST', input)),
  update: (id: string, input: UpdateChargerInput) =>
    apiRequest<ChargerDto>(`/chargers/${id}`, json('PATCH', input)),
  setRules: (id: string, rules: AvailabilityRule[]) =>
    apiRequest<ChargerDto>(`/chargers/${id}/availability-rules`, json('PUT', { rules })),
  setLoadGuard: (id: string, loadGuard: LoadGuard | null) =>
    apiRequest<ChargerDto>(`/chargers/${id}/load-guard`, json('PUT', { loadGuard })),
  publish: (id: string) => apiRequest<ChargerDto>(`/chargers/${id}/publish`, json('POST')),
  deactivate: (id: string) => apiRequest<ChargerDto>(`/chargers/${id}/deactivate`, json('POST')),
  confirmAvailability: (id: string) =>
    apiRequest<ChargerDto>(`/chargers/${id}/confirm-availability`, json('POST')),
  uploadImages: (id: string, files: File[]) => {
    const body = new FormData();
    for (const file of files) body.append('images', file);
    return apiRequest<ChargerDto>(`/chargers/${id}/images`, { method: 'POST', body });
  },
  removeImage: (id: string, imageId: string) =>
    apiRequest<ChargerDto>(`/chargers/${id}/images/${imageId}`, { method: 'DELETE' }),
};
