import { type BookingDto, DEFAULT_BOOKING_POLICY, isLateCancellation } from '@ev-share/shared';
import { useState } from 'react';
import { FormError, TextareaField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { type BookingAction, useBookingAction } from '../hooks';

const CONFIRM_TEXT: Record<BookingAction, { button: string; confirm: string; note: string }> = {
  approve: {
    button: 'Accept',
    confirm: 'Accept request',
    note: 'Message to the driver (optional)',
  },
  reject: {
    button: 'Decline',
    confirm: 'Decline request',
    note: 'Reason (optional, shown to the driver)',
  },
  cancel: {
    button: 'Cancel booking',
    confirm: 'Yes, cancel',
    note: 'Reason (optional, shown to the other side)',
  },
};

/** What the viewer may do now, with an optional note and a confirmation step. */
export function BookingActions({ booking }: { booking: BookingDto }) {
  const action = useBookingAction();
  const [open, setOpen] = useState<BookingAction | null>(null);
  const [note, setNote] = useState('');

  const isHost = booking.viewerRole === 'HOST';
  const available: BookingAction[] =
    booking.status === 'PENDING'
      ? isHost
        ? ['approve', 'reject']
        : ['cancel']
      : booking.status === 'CONFIRMED'
        ? ['cancel']
        : [];
  if (available.length === 0) return null;

  const late =
    booking.status === 'CONFIRMED' &&
    isLateCancellation(new Date(), new Date(booking.startAt), DEFAULT_BOOKING_POLICY);

  if (open) {
    const text = CONFIRM_TEXT[open];
    return (
      <div className="flex flex-col gap-3 rounded-lg border p-4">
        {open === 'cancel' && (
          <p className="text-sm">
            {isHost
              ? 'Cancelling a confirmed booking is recorded against your listing’s reliability.'
              : 'Cancelling frees the time for other drivers.'}
            {late &&
              ' It is less than 2 hours to the start, so this counts as a late cancellation.'}
          </p>
        )}
        <TextareaField
          label={text.note}
          value={note}
          maxLength={500}
          rows={2}
          onChange={(e) => setNote(e.target.value)}
        />
        <FormError error={action.error} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant={open === 'approve' ? 'default' : 'destructive'}
            disabled={action.isPending}
            onClick={() =>
              action.mutate(
                { id: booking.id, action: open, note: note.trim() || undefined },
                { onSuccess: () => setOpen(null) },
              )
            }
          >
            {text.confirm}
          </Button>
          <Button
            variant="outline"
            disabled={action.isPending}
            onClick={() => {
              setOpen(null);
              action.reset();
            }}
          >
            Keep it
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {available.map((name) => (
        <Button
          key={name}
          variant={name === 'approve' ? 'default' : 'outline'}
          onClick={() => {
            setNote('');
            setOpen(name);
          }}
        >
          {CONFIRM_TEXT[name].button}
        </Button>
      ))}
    </div>
  );
}
