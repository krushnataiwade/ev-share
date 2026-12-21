import { timeAgo } from '@/lib/relativeTime';
import { useChargerReviews } from '../hooks';
import { StarRating } from './Stars';

/** Reviews on a charger's public page: the average, a 5★–1★ breakdown and the newest reviews. */
export function ChargerReviews({ chargerId }: { chargerId: string }) {
  const { data, isPending, isError } = useChargerReviews(chargerId);
  if (isPending) return <p className="text-sm text-muted-foreground">Loading reviews…</p>;
  if (isError) return <p className="text-sm text-muted-foreground">Reviews could not be loaded.</p>;
  if (!data.rating) {
    return (
      <p className="text-sm text-muted-foreground">
        No reviews yet. Reviews come only from riders who completed a booking here.
      </p>
    );
  }
  const { average, count } = data.rating;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <span className="text-3xl font-semibold">{average.toFixed(1)}</span>
          <span className="flex flex-col">
            <StarRating value={average} />
            <span className="text-sm text-muted-foreground">
              {count === 1 ? '1 review' : `${count} reviews`}
            </span>
          </span>
        </div>
        <ul className="flex min-w-48 flex-1 flex-col gap-1 text-xs" aria-label="Reviews by stars">
          {[5, 4, 3, 2, 1].map((stars) => {
            const n = data.distribution[stars - 1] ?? 0;
            return (
              <li key={stars} className="flex items-center gap-2">
                <span className="w-6 text-right">{stars}★</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-amber-400"
                    style={{ width: `${(n / count) * 100}%` }}
                  />
                </span>
                <span className="w-6 text-muted-foreground">{n}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <ul className="flex flex-col divide-y">
        {data.reviews.map((review) => (
          <li key={review.id} className="flex flex-col gap-1.5 py-3 text-sm first:pt-0">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{review.authorName}</span>
              <StarRating value={review.rating} />
              <span className="text-muted-foreground">{timeAgo(new Date(review.createdAt))}</span>
            </span>
            {review.comment && <p className="whitespace-pre-line">{review.comment}</p>}
            {review.hostReply && (
              <p className="rounded-md bg-muted px-3 py-2">
                <span className="font-medium">Host’s reply: </span>
                {review.hostReply}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
