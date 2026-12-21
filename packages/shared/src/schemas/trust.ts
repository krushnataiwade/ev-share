import { z } from 'zod';
import { uuidSchema } from './common';

/**
 * Trust data (Phase 7): reviews after a completed booking, favourite chargers and problem
 * reports. Reviews are public; reports go to the admins only.
 */
export const REVIEW_WINDOW_DAYS = 14;
export const REVIEW_COMMENT_MAX = 1000;

export const REPORT_CATEGORIES = [
  'CHARGER_FAULT',
  'NOT_ACCESSIBLE_ON_ARRIVAL',
  'SAFETY',
  'LISTING_INACCURATE',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  CHARGER_FAULT: 'The charger or socket did not work',
  NOT_ACCESSIBLE_ON_ARRIVAL: 'I could not get to the charger',
  SAFETY: 'Safety problem (wiring, heat, fire risk)',
  LISTING_INACCURATE: 'The listing is wrong (price, power, photos)',
};

export const REPORT_STATUSES = ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REVIEW_STATUSES = ['PUBLISHED', 'HIDDEN'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max, `Keep it under ${max} characters`).optional(),
  );

/** `POST /bookings/:id/review` */
export const createReviewSchema = z.object({
  rating: z.coerce
    .number({ error: 'Choose 1 to 5 stars' })
    .int('Choose 1 to 5 stars')
    .min(1, 'Choose 1 to 5 stars')
    .max(5, 'Choose 1 to 5 stars'),
  comment: optionalText(REVIEW_COMMENT_MAX),
});
export type CreateReviewInput = z.input<typeof createReviewSchema>;

/** `POST /reviews/:id/reply`: the host answers once. */
export const reviewReplySchema = z.object({
  reply: z
    .string({ error: 'Write a reply' })
    .trim()
    .min(2, 'Write a reply')
    .max(REVIEW_COMMENT_MAX, `Keep it under ${REVIEW_COMMENT_MAX} characters`),
});

/** `POST /reports`: about a charger, a booking or a review (at least one). */
export const createReportSchema = z
  .object({
    chargerId: uuidSchema.optional(),
    bookingId: uuidSchema.optional(),
    reviewId: uuidSchema.optional(),
    category: z.enum(REPORT_CATEGORIES, { error: 'Choose what went wrong' }),
    description: z
      .string({ error: 'Describe the problem' })
      .trim()
      .min(10, 'Describe the problem in a sentence or two')
      .max(1000, 'Keep it under 1000 characters'),
  })
  .refine((r) => r.chargerId || r.bookingId || r.reviewId, {
    error: 'Say what the report is about',
    path: ['chargerId'],
  });
export type CreateReportInput = z.input<typeof createReportSchema>;

/** Average stars and how many reviews; null when there are none. */
export interface RatingSummaryDto {
  average: number;
  count: number;
}

export interface ReviewDto {
  id: string;
  rating: number;
  comment: string | null;
  /** First name only. */
  authorName: string;
  createdAt: string;
  hostReply: string | null;
  hostRepliedAt: string | null;
}

/** `GET /chargers/:id/reviews`: the summary and the newest published reviews. */
export interface ChargerReviewsDto {
  rating: RatingSummaryDto | null;
  /** Count of 1★ … 5★ reviews (index 0 = 1★). */
  distribution: [number, number, number, number, number];
  reviews: ReviewDto[];
}

export interface ReportDto {
  id: string;
  category: ReportCategory;
  description: string;
  status: ReportStatus;
  chargerId: string | null;
  bookingId: string | null;
  reviewId: string | null;
  resolutionNote: string | null;
  createdAt: string;
}
