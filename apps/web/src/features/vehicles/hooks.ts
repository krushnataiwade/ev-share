import type { UpdateVehicleInput } from '@ev-share/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { vehiclesApi } from './api';

export const vehicleKeys = { all: ['vehicles'] as const };

/** The signed-in user's cars; pass `false` for visitors (the list needs a session). */
export function useVehicles(enabled = true) {
  return useQuery({ queryKey: vehicleKeys.all, queryFn: vehiclesApi.list, enabled });
}

/** Creating, editing or deleting can move the default flag, so the whole list is refetched. */
function useInvalidateVehicles() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: vehicleKeys.all });
}

export function useCreateVehicle() {
  const invalidate = useInvalidateVehicles();
  return useMutation({ mutationFn: vehiclesApi.create, onSuccess: invalidate });
}

export function useUpdateVehicle() {
  const invalidate = useInvalidateVehicles();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateVehicleInput }) =>
      vehiclesApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteVehicle() {
  const invalidate = useInvalidateVehicles();
  return useMutation({ mutationFn: vehiclesApi.remove, onSuccess: invalidate });
}
