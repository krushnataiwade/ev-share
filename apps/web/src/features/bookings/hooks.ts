import type {
  AvailabilityBlockInput,
  BookingDto,
  BookingScope,
  CreateBookingInput,
  HostBookingScope,
} from '@ev-share/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth';
import { bookingsApi, notificationsApi } from './api';

export const bookingKeys = {
  all: ['bookings'] as const,
  detail: (id: string) => ['bookings', 'detail', id] as const,
  mine: (scope: BookingScope, page: number) => ['bookings', 'mine', scope, page] as const,
  host: (scope: HostBookingScope, page: number) => ['bookings', 'host', scope, page] as const,
  slots: (chargerId: string) => ['bookings', 'slots', chargerId] as const,
  blocks: (chargerId: string) => ['bookings', 'blocks', chargerId] as const,
};

export const notificationKeys = {
  all: ['notifications'] as const,
  list: ['notifications', 'list'] as const,
  unread: ['notifications', 'unread'] as const,
};

/** Free time for the next 14 days. */
export function useFreeSlots(chargerId: string, enabled = true) {
  return useQuery({
    queryKey: bookingKeys.slots(chargerId),
    queryFn: () => {
      const to = new Date(Date.now() + 14 * 24 * 60 * 60_000).toISOString();
      return bookingsApi.freeSlots(chargerId, undefined, to);
    },
    enabled,
  });
}

export function useBooking(id: string) {
  return useQuery({ queryKey: bookingKeys.detail(id), queryFn: () => bookingsApi.get(id) });
}

export function useMyBookings(scope: BookingScope, page: number) {
  return useQuery({
    queryKey: bookingKeys.mine(scope, page),
    queryFn: () => bookingsApi.mine(scope, page),
    placeholderData: keepPreviousData,
  });
}

export function useHostBookings(scope: HostBookingScope, page: number, enabled = true) {
  return useQuery({
    queryKey: bookingKeys.host(scope, page),
    queryFn: () => bookingsApi.forHost(scope, page),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** After any booking change: store the fresh booking, refresh lists, slots and notifications. */
function useAfterBookingChange() {
  const queryClient = useQueryClient();
  return (booking: BookingDto) => {
    queryClient.setQueryData(bookingKeys.detail(booking.id), booking);
    void queryClient.invalidateQueries({ queryKey: ['bookings', 'mine'] });
    void queryClient.invalidateQueries({ queryKey: ['bookings', 'host'] });
    void queryClient.invalidateQueries({ queryKey: bookingKeys.slots(booking.charger.id) });
    void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
  };
}

export function useCreateBooking() {
  const afterChange = useAfterBookingChange();
  return useMutation({
    mutationFn: ({ input, key }: { input: CreateBookingInput; key: string }) =>
      bookingsApi.create(input, key),
    onSuccess: afterChange,
  });
}

export type BookingAction = 'approve' | 'reject' | 'cancel';

export function useBookingAction() {
  const afterChange = useAfterBookingChange();
  return useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: BookingAction; note?: string }) =>
      bookingsApi[action](id, note),
    onSuccess: afterChange,
  });
}

export function useBlocks(chargerId: string) {
  return useQuery({
    queryKey: bookingKeys.blocks(chargerId),
    queryFn: () => bookingsApi.blocks(chargerId),
  });
}

export function useBlockMutations(chargerId: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: bookingKeys.blocks(chargerId) });
    void queryClient.invalidateQueries({ queryKey: bookingKeys.slots(chargerId) });
  };
  return {
    add: useMutation({
      mutationFn: (input: AvailabilityBlockInput) => bookingsApi.addBlock(chargerId, input),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (blockId: string) => bookingsApi.removeBlock(chargerId, blockId),
      onSuccess: refresh,
    }),
  };
}

/** Polls once a minute while signed in, so the header badge stays current. */
export function useUnreadCount() {
  const signedIn = useAuthStore((s) => s.user !== null);
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: notificationsApi.unreadCount,
    enabled: signedIn,
    refetchInterval: 60_000,
  });
}

export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.list,
    queryFn: () => notificationsApi.list(),
    enabled,
  });
}

export function useNotificationMutations() {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
  return {
    markRead: useMutation({ mutationFn: notificationsApi.markRead, onSuccess: refresh }),
    markAllRead: useMutation({ mutationFn: notificationsApi.markAllRead, onSuccess: refresh }),
  };
}
