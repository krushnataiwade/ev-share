import type {
  AvailabilityBlockInput,
  BookingDto,
  BookingScope,
  CheckInInput,
  CreateBookingInput,
  HostBookingScope,
  MeterKind,
  StartSessionInput,
} from '@ev-share/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth';
import { bookingsApi, notificationsApi } from './api';
import { checkInPhase } from './checkIn';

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

/** Polls every 3 s while a simulated session runs; the server computes the progress (§13). */
export function useBooking(id: string) {
  return useQuery({
    queryKey: bookingKeys.detail(id),
    queryFn: () => bookingsApi.get(id),
    // Also every 5 s during check-in, so the driver sees the host's check-in by code.
    refetchInterval: ({ state: { data } }) => {
      if (data?.session?.status === 'ACTIVE') return 3000;
      if (data?.status === 'CONFIRMED' && checkInPhase(data, Date.now()) === 'open') return 5000;
      return false;
    },
  });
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
export function useAfterBookingChange() {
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

/** Shown once: the token and code are not stored in readable form. */
export function usePass() {
  return useMutation({ mutationFn: (id: string) => bookingsApi.pass(id) });
}

/** Check-in, check-out, access problems and the charging session: each returns the booking. */
export function useBookingStep() {
  const afterChange = useAfterBookingChange();
  const options = { onSuccess: afterChange };
  return {
    checkIn: useMutation({
      mutationFn: ({ id, input }: { id: string; input: CheckInInput }) =>
        bookingsApi.checkIn(id, input),
      ...options,
    }),
    checkOut: useMutation({ mutationFn: (id: string) => bookingsApi.checkOut(id), ...options }),
    reportAccessFailure: useMutation({
      mutationFn: ({ id, note }: { id: string; note: string }) =>
        bookingsApi.reportAccessFailure(id, note),
      ...options,
    }),
    startSession: useMutation({
      mutationFn: ({ id, input }: { id: string; input: StartSessionInput }) =>
        bookingsApi.startSession(id, input),
      ...options,
    }),
    stopSession: useMutation({
      mutationFn: (id: string) => bookingsApi.stopSession(id),
      ...options,
    }),
  };
}

/** Meter photos (read by AI) and the person's confirmation; both return the booking. */
export function useMeterReadings() {
  const afterChange = useAfterBookingChange();
  return {
    upload: useMutation({
      mutationFn: ({ id, kind, file }: { id: string; kind: MeterKind; file: File }) =>
        bookingsApi.uploadMeter(id, kind, file),
      onSuccess: afterChange,
    }),
    confirm: useMutation({
      mutationFn: ({ id, kind, valueKwh }: { id: string; kind: MeterKind; valueKwh: number }) =>
        bookingsApi.confirmMeter(id, kind, valueKwh),
      onSuccess: afterChange,
    }),
  };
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
