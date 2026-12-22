import type {
  AvailabilityBlockDto,
  AvailabilityBlockInput,
  BookingDto,
  BookingPassDto,
  BookingScope,
  CheckInInput,
  CreateBookingInput,
  FreeSlotsDto,
  GatePassDto,
  HostBookingScope,
  MeterKind,
  NotificationDto,
  StartSessionInput,
} from '@ev-share/shared';
import { apiPage, apiRequest } from '@/lib/api';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body !== undefined && { body: JSON.stringify(body) }),
});

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const bookingsApi = {
  freeSlots: (chargerId: string, from?: string, to?: string) =>
    apiRequest<FreeSlotsDto>(`/chargers/${chargerId}/availability${query({ from, to })}`),
  /** The key makes a retry (e.g. after a dropped connection) return the same booking. */
  create: (input: CreateBookingInput, idempotencyKey: string) =>
    apiRequest<BookingDto>('/bookings', {
      ...json('POST', input),
      headers: { 'Idempotency-Key': idempotencyKey },
    }),
  get: (id: string) => apiRequest<BookingDto>(`/bookings/${id}`),
  mine: (scope: BookingScope, page: number) =>
    apiPage<BookingDto[]>(`/bookings/me${query({ scope, page })}`),
  forHost: (scope: HostBookingScope, page: number) =>
    apiPage<BookingDto[]>(`/hosts/me/bookings${query({ scope, page })}`),
  approve: (id: string, note?: string) =>
    apiRequest<BookingDto>(`/bookings/${id}/approve`, json('POST', { note })),
  reject: (id: string, note?: string) =>
    apiRequest<BookingDto>(`/bookings/${id}/reject`, json('POST', { note })),
  cancel: (id: string, note?: string) =>
    apiRequest<BookingDto>(`/bookings/${id}/cancel`, json('POST', { note })),
  /** A new check-in pass; any earlier pass of this booking stops working. */
  pass: (id: string) => apiRequest<BookingPassDto>(`/bookings/${id}/pass`, json('POST')),
  checkIn: (id: string, input: CheckInInput) =>
    apiRequest<BookingDto>(`/bookings/${id}/check-in`, json('POST', input)),
  checkOut: (id: string) => apiRequest<BookingDto>(`/bookings/${id}/check-out`, json('POST')),
  reportAccessFailure: (id: string, note: string) =>
    apiRequest<BookingDto>(`/bookings/${id}/report-access-failure`, json('POST', { note })),
  startSession: (id: string, input: StartSessionInput) =>
    apiRequest<BookingDto>(`/bookings/${id}/session`, json('POST', input)),
  stopSession: (id: string) => apiRequest<BookingDto>(`/bookings/${id}/session/stop`, json('POST')),
  /** Public: the guard opens it without an account. */
  gatePass: (id: string, signature: string) =>
    apiRequest<GatePassDto>(`/gate-passes/${id}/${encodeURIComponent(signature)}`, { auth: false }),
  uploadMeter: (id: string, kind: MeterKind, file: File) => {
    const body = new FormData();
    body.append('kind', kind); // before the photo, so the server has it when the file arrives
    body.append('photo', file);
    return apiRequest<BookingDto>(`/bookings/${id}/meter-readings`, { method: 'POST', body });
  },
  confirmMeter: (id: string, kind: MeterKind, valueKwh: number) =>
    apiRequest<BookingDto>(`/bookings/${id}/meter-readings/${kind}`, json('PATCH', { valueKwh })),
  blocks: (chargerId: string) =>
    apiRequest<AvailabilityBlockDto[]>(`/chargers/${chargerId}/blocks`),
  addBlock: (chargerId: string, input: AvailabilityBlockInput) =>
    apiRequest<AvailabilityBlockDto>(`/chargers/${chargerId}/blocks`, json('POST', input)),
  removeBlock: (chargerId: string, blockId: string) =>
    apiRequest<void>(`/chargers/${chargerId}/blocks/${blockId}`, { method: 'DELETE' }),
};

export const notificationsApi = {
  list: (page = 1, limit = 8) =>
    apiPage<NotificationDto[]>(`/notifications${query({ page, limit })}`),
  unreadCount: () => apiRequest<{ count: number }>('/notifications/unread-count'),
  markRead: (id: string) => apiRequest<NotificationDto>(`/notifications/${id}/read`, json('POST')),
  markAllRead: () => apiRequest<{ updated: number }>('/notifications/read-all', json('POST')),
};
