import type { CreateVehicleInput, UpdateVehicleInput, VehicleDto } from '@ev-share/shared';
import { apiRequest } from '@/lib/api';

const BASE = '/users/me/vehicles';

export const vehiclesApi = {
  list: () => apiRequest<VehicleDto[]>(BASE),
  create: (input: CreateVehicleInput) =>
    apiRequest<VehicleDto>(BASE, { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, input: UpdateVehicleInput) =>
    apiRequest<VehicleDto>(`${BASE}/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  remove: (id: string) => apiRequest<void>(`${BASE}/${id}`, { method: 'DELETE' }),
};
