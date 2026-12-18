import { type BookingProposalDto, formatPaise } from '@ev-share/shared';
import { CalendarClock, Car, IndianRupee, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { bookingAmount } from '@/features/bookings/format';
import type { ProposalState } from '../conversation';

const UNIT = { PER_HOUR: 'hour', PER_KWH: 'kWh' } as const;

const SETTLED: Record<Exclude<ProposalState, 'open'>, string> = {
  booked: 'Booked',
  cancelled: 'Not booked',
  replaced: 'Replaced by a newer suggestion',
};

interface ProposalCardProps {
  proposal: BookingProposalDto;
  state: ProposalState;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A booking ChargeMate suggests. Nothing is booked until the user presses Confirm here. */
export function ProposalCard({
  proposal,
  state,
  pending,
  error,
  onConfirm,
  onCancel,
}: ProposalCardProps) {
  const instant = proposal.bookingMode === 'INSTANT';
  return (
    <section
      aria-label={`Suggested booking: ${proposal.chargerTitle}`}
      className="mt-2 rounded-lg border bg-card p-3 text-sm text-card-foreground"
    >
      <p className="font-medium">{proposal.chargerTitle}</p>
      <ul className="mt-2 space-y-1 text-muted-foreground">
        <li className="flex items-center gap-2">
          <MapPin className="size-4 shrink-0" aria-hidden="true" />
          {proposal.locality}
        </li>
        <li className="flex items-center gap-2">
          <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
          {proposal.timeLabel}
        </li>
        <li className="flex items-center gap-2">
          <Car className="size-4 shrink-0" aria-hidden="true" />
          {proposal.vehicle?.nickname ?? 'No vehicle'}
        </li>
        <li className="flex items-center gap-2">
          <IndianRupee className="size-4 shrink-0" aria-hidden="true" />
          {bookingAmount(proposal)} ({formatPaise(proposal.unitPrice)} per{' '}
          {UNIT[proposal.pricingModel]})
        </li>
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        {instant ? 'Booked as soon as you confirm.' : 'The host must accept your request.'}
      </p>

      {state === 'open' ? (
        <>
          {error && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <Button size="sm" className="flex-1" onClick={onConfirm} disabled={pending}>
              {pending ? 'Booking…' : instant ? 'Confirm booking' : 'Send request'}
            </Button>
            <Button size="sm" variant="outline" onClick={onCancel} disabled={pending}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-3 text-xs font-medium">{SETTLED[state]}</p>
      )}
    </section>
  );
}
