import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bookingKeys, useAfterBookingChange } from '@/features/bookings/hooks';
import { useAuthStore } from '@/stores/auth';
import { trustApi } from './api';

export const trustKeys = {
  reviews: (chargerId: string) => ['reviews', chargerId] as const,
  scores: (chargerId: string) => ['scores', chargerId] as const,
  favorites: ['favorites'] as const,
};

export function useChargerReviews(chargerId: string) {
  return useQuery({
    queryKey: trustKeys.reviews(chargerId),
    queryFn: () => trustApi.reviews(chargerId),
  });
}

export function useChargerScores(chargerId: string) {
  return useQuery({
    queryKey: trustKeys.scores(chargerId),
    queryFn: () => trustApi.scores(chargerId),
  });
}

export function useReviewBooking(bookingId: string) {
  const afterChange = useAfterBookingChange();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { rating: number; comment?: string }) => trustApi.review(bookingId, input),
    onSuccess: (booking) => {
      afterChange(booking);
      void queryClient.invalidateQueries({ queryKey: trustKeys.reviews(booking.charger.id) });
    },
  });
}

export function useReplyToReview(bookingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reviewId, reply }: { reviewId: string; reply: string }) =>
      trustApi.reply(reviewId, reply),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: bookingKeys.detail(bookingId) });
      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
    },
  });
}

/** The signed-in user's saved chargers (none for visitors). */
export function useFavorites() {
  const signedIn = useAuthStore((s) => s.user !== null);
  return useQuery({
    queryKey: trustKeys.favorites,
    queryFn: trustApi.favorites,
    enabled: signedIn,
  });
}

export function useToggleFavorite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ chargerId, saved }: { chargerId: string; saved: boolean }) =>
      saved ? trustApi.unsave(chargerId) : trustApi.save(chargerId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: trustKeys.favorites }),
  });
}

export function useReport() {
  return useMutation({ mutationFn: trustApi.report });
}
