import { REVIEW_WINDOW_DAYS, type ReviewDto } from '@ev-share/shared';

/** "Asha" from "Asha Rao": reviews show first names only. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

interface ReviewRow {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
  hostReply: string | null;
  hostRepliedAt: Date | null;
}

export const toReviewDto = (row: ReviewRow, authorName: string): ReviewDto => ({
  id: row.id,
  rating: row.rating,
  comment: row.comment,
  authorName: firstName(authorName),
  createdAt: row.createdAt.toISOString(),
  hostReply: row.hostReply,
  hostRepliedAt: row.hostRepliedAt?.toISOString() ?? null,
});

const DAY_MS = 24 * 60 * 60_000;

/** The driver may review a completed booking once, within 14 days of its end. */
export const reviewDeadline = (completedAt: Date) =>
  new Date(completedAt.getTime() + REVIEW_WINDOW_DAYS * DAY_MS);
