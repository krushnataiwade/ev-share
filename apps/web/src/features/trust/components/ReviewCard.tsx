import type { BookingDto, ReviewDto } from '@ev-share/shared';
import { MessageSquareReply, Star } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { FormError, TextareaField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useReplyToReview, useReviewBooking } from '../hooks';
import { StarInput, StarRating } from './Stars';

function ReviewText({ review }: { review: ReviewDto }) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <StarRating value={review.rating} />
      {review.comment && <p className="whitespace-pre-line">{review.comment}</p>}
      {review.hostReply && (
        <p className="rounded-md bg-muted px-3 py-2">
          <span className="font-medium">Host’s reply: </span>
          {review.hostReply}
        </p>
      )}
    </div>
  );
}

function ReviewForm({ booking }: { booking: BookingDto }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [missing, setMissing] = useState(false);
  const review = useReviewBooking(booking.id);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (rating === 0) return setMissing(true);
    review.mutate({ rating, comment });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <StarInput
        value={rating}
        onChange={(value) => {
          setRating(value);
          setMissing(false);
        }}
      />
      {missing && (
        <p role="alert" className="text-sm text-destructive">
          Choose 1 to 5 stars.
        </p>
      )}
      <TextareaField
        label="What was it like? (optional)"
        hint="Others read this before booking. Keep it about the charger and the access."
        value={comment}
        maxLength={1000}
        onChange={(event) => setComment(event.target.value)}
      />
      <FormError error={review.error} title="Could not post the review" />
      <Button type="submit" disabled={review.isPending} className="self-start">
        {review.isPending ? 'Posting…' : 'Post review'}
      </Button>
    </form>
  );
}

function ReplyForm({ booking, review }: { booking: BookingDto; review: ReviewDto }) {
  const [reply, setReply] = useState('');
  const mutation = useReplyToReview(booking.id);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate({ reviewId: review.id, reply });
      }}
      className="flex flex-col gap-3 border-t pt-4"
    >
      <TextareaField
        label="Reply to this review (once)"
        value={reply}
        maxLength={1000}
        onChange={(event) => setReply(event.target.value)}
      />
      <FormError error={mutation.error} title="Could not post the reply" />
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={mutation.isPending || reply.trim().length < 2}
        className="self-start"
      >
        <MessageSquareReply aria-hidden="true" />
        {mutation.isPending ? 'Posting…' : 'Post reply'}
      </Button>
    </form>
  );
}

/** After a completed booking: the driver's review form, or the review (and the host's reply). */
export function ReviewCard({ booking }: { booking: BookingDto }) {
  const { review, canReview, viewerRole } = booking;
  if (!review && !canReview) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2">
            <Star className="size-5 text-amber-500" aria-hidden="true" />
            {review
              ? viewerRole === 'DRIVER'
                ? 'Your review'
                : 'The driver’s review'
              : 'How was it?'}
          </h2>
        </CardTitle>
        {!review && (
          <CardDescription>
            Rate this charger. Reviews help other riders, and you can post one for 14 days.
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {review ? <ReviewText review={review} /> : <ReviewForm booking={booking} />}
        {review && viewerRole === 'HOST' && !review.hostReply && (
          <ReplyForm booking={booking} review={review} />
        )}
      </CardContent>
    </Card>
  );
}
