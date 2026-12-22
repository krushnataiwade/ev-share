import type { AvailabilityRule, ChargerDto, LoadGuard, UpdateChargerInput } from '@ev-share/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { hostKeys } from '@/features/hosts/hooks';
import { chargersApi } from './api';

export const chargerKeys = { detail: (id: string) => ['chargers', id] as const };

export function useCharger(id: string) {
  return useQuery({ queryKey: chargerKeys.detail(id), queryFn: () => chargersApi.get(id) });
}

/** Every charger mutation returns the fresh charger: store it and refresh the host's list. */
function useChargerMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<ChargerDto>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (charger) => {
      queryClient.setQueryData(chargerKeys.detail(charger.id), charger);
      void queryClient.invalidateQueries({ queryKey: hostKeys.chargers });
    },
  });
}

export const useCreateCharger = () => useChargerMutation(chargersApi.create);

export const useUpdateCharger = () =>
  useChargerMutation(({ id, input }: { id: string; input: UpdateChargerInput }) =>
    chargersApi.update(id, input),
  );

export const useSetAvailabilityRules = () =>
  useChargerMutation(({ id, rules }: { id: string; rules: AvailabilityRule[] }) =>
    chargersApi.setRules(id, rules),
  );

export const useSetLoadGuard = () =>
  useChargerMutation(({ id, loadGuard }: { id: string; loadGuard: LoadGuard | null }) =>
    chargersApi.setLoadGuard(id, loadGuard),
  );

export const usePublishCharger = () => useChargerMutation(chargersApi.publish);
export const useDeactivateCharger = () => useChargerMutation(chargersApi.deactivate);
export const useConfirmAvailability = () => useChargerMutation(chargersApi.confirmAvailability);

export const useUploadChargerImages = () =>
  useChargerMutation(({ id, files }: { id: string; files: File[] }) =>
    chargersApi.uploadImages(id, files),
  );

export const useRemoveChargerImage = () =>
  useChargerMutation(({ id, imageId }: { id: string; imageId: string }) =>
    chargersApi.removeImage(id, imageId),
  );
