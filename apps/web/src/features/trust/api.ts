import type {
  BookingDto,
  ChargerReviewsDto,
  ChargerScoresDto,
  ChargerSummaryDto,
  CreateReportInput,
  CreateReviewInput,
  ReportDto,
  ReviewDto,
} from '@ev-share/shared';
import { apiRequest } from '@/lib/api';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body !== undefined && { body: JSON.stringify(body) }),
});

export const trustApi = {
  reviews: (chargerId: string) =>
    apiRequest<ChargerReviewsDto>(`/chargers/${chargerId}/reviews`, { auth: false }),
  scores: (chargerId: string) =>
    apiRequest<ChargerScoresDto>(`/chargers/${chargerId}/scores`, { auth: false }),
  review: (bookingId: string, input: CreateReviewInput) =>
    apiRequest<BookingDto>(`/bookings/${bookingId}/review`, json('POST', input)),
  reply: (reviewId: string, reply: string) =>
    apiRequest<ReviewDto>(`/reviews/${reviewId}/reply`, json('POST', { reply })),
  favorites: () => apiRequest<ChargerSummaryDto[]>('/favorites'),
  save: (chargerId: string) => apiRequest<void>(`/favorites/${chargerId}`, json('PUT')),
  unsave: (chargerId: string) => apiRequest<void>(`/favorites/${chargerId}`, json('DELETE')),
  report: (input: CreateReportInput) => apiRequest<ReportDto>('/reports', json('POST', input)),
};
