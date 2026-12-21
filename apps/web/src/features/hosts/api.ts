import type {
  BecomeHostInput,
  ChargerDto,
  HostEarningsDto,
  HostProfileDto,
  UpdateHostProfileInput,
} from '@ev-share/shared';
import { apiRequest } from '@/lib/api';

export const hostsApi = {
  becomeHost: (input: BecomeHostInput) =>
    apiRequest<HostProfileDto>('/hosts/me', { method: 'POST', body: JSON.stringify(input) }),
  me: () => apiRequest<HostProfileDto>('/hosts/me'),
  update: (input: UpdateHostProfileInput) =>
    apiRequest<HostProfileDto>('/hosts/me', { method: 'PATCH', body: JSON.stringify(input) }),
  myChargers: () => apiRequest<ChargerDto[]>('/hosts/me/chargers'),
  earnings: () => apiRequest<HostEarningsDto>('/hosts/me/earnings'),
};
