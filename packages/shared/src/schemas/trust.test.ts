import { describe, expect, it } from 'vitest';
import { createReportSchema, createReviewSchema, reviewReplySchema } from './trust';

describe('trust schemas', () => {
  it('accepts 1–5 whole stars and an optional comment', () => {
    expect(createReviewSchema.parse({ rating: '5', comment: '  ' })).toEqual({ rating: 5 });
    expect(createReviewSchema.parse({ rating: 3, comment: ' Socket was loose ' })).toEqual({
      rating: 3,
      comment: 'Socket was loose',
    });
    for (const rating of [0, 6, 4.5]) {
      expect(createReviewSchema.safeParse({ rating }).success).toBe(false);
    }
  });

  it('needs a real reply', () => {
    expect(reviewReplySchema.safeParse({ reply: ' ' }).success).toBe(false);
    expect(reviewReplySchema.parse({ reply: 'Thanks!' })).toEqual({ reply: 'Thanks!' });
  });

  it('needs a target, a category and a description for a report', () => {
    const chargerId = '0b6f6a3e-8f1c-4f7a-9a7e-2f4c1d2e3f40';
    expect(
      createReportSchema.safeParse({ category: 'SAFETY', description: 'Socket gets very hot' })
        .success,
    ).toBe(false);
    expect(
      createReportSchema.safeParse({ chargerId, category: 'SAFETY', description: 'hot' }).success,
    ).toBe(false);
    expect(
      createReportSchema.parse({
        chargerId,
        category: 'SAFETY',
        description: 'Socket gets very hot',
      }),
    ).toMatchObject({ chargerId, category: 'SAFETY' });
  });
});
