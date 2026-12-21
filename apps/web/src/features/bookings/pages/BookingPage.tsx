import { type BookingDto, formatInstant } from '@ev-share/shared';
import { Car, Clock, KeyRound, MapPin, ReceiptIndianRupee } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { FormError } from '@/components/form';
import { PageLoading } from '@/components/PageLoading';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PlugInMark } from '@/components/ev';
import { formatPrice } from '@/features/chargers/format';
import { ReportProblem } from '@/features/trust/components/ReportProblem';
import { ReviewCard } from '@/features/trust/components/ReviewCard';
import { BookingActions } from '../components/BookingActions';
import { CheckInCard, ScannedPassCard } from '../components/CheckInCard';
import { SessionCard } from '../components/SessionCard';
import { BOOKING_STATUS_LABELS, BOOKING_STATUS_TONE, bookingAmount, bookingTime } from '../format';
import { useBooking } from '../hooks';

const ACTOR_WORDS = { USER: 'Driver', HOST: 'Host', ADMIN: 'EV Share', SYSTEM: 'Automatic' };

/** An instant on the booking, in the charger's time zone. */
const at = (iso: string, booking: BookingDto) =>
  formatInstant(new Date(iso), booking.charger.timezone);

/** One plain sentence on where the booking stands and what happens next. */
function StatusMessage({ booking }: { booking: BookingDto }) {
  const isHost = booking.viewerRole === 'HOST';
  const lastNote = [...booking.events].reverse().find((event) => event.note)?.note;
  switch (booking.status) {
    case 'PENDING':
      return (
        <p>
          {isHost
            ? `Accept or decline by ${booking.hostRespondBy ? at(booking.hostRespondBy, booking) : 'the start'}. Unanswered requests expire.`
            : `Waiting for ${booking.charger.host.displayName} to answer, at the latest by ${booking.hostRespondBy ? at(booking.hostRespondBy, booking) : 'the start'}. You will get a notification.`}
        </p>
      );
    case 'CONFIRMED':
      return (
        <p>
          {isHost
            ? `${booking.driver.name} is coming. Keep the charger free for this time.`
            : 'Your booking is confirmed. The address and access notes are below.'}
        </p>
      );
    case 'CHECKED_IN':
      return (
        <p>
          {isHost
            ? `${booking.driver.name} is checked in until the end of the booking.`
            : 'You are checked in. Start charging below and check out when you leave.'}
        </p>
      );
    case 'COMPLETED':
      return <p>This booking has ended.</p>;
    case 'CANCELLED':
      return (
        <p>
          Cancelled by{' '}
          {booking.cancelledBy === 'USER'
            ? isHost
              ? booking.driver.name
              : 'you'
            : booking.cancelledBy === 'HOST'
              ? isHost
                ? 'you'
                : 'the host'
              : 'EV Share'}
          {booking.cancelledAt && ` on ${at(booking.cancelledAt, booking)}`}
          {booking.isLateCancellation && ' (less than 2 hours before the start)'}.
          {booking.cancellationNote && ` Note: “${booking.cancellationNote}”`}
        </p>
      );
    case 'REJECTED':
      return (
        <p>
          {isHost ? 'You declined this request.' : 'The host declined this request.'}
          {lastNote && ` Note: “${lastNote}”`}
        </p>
      );
    case 'EXPIRED':
      return <p>The request expired: the host did not answer in time.</p>;
    case 'NO_SHOW':
      return (
        <p>
          {isHost
            ? `${booking.driver.name} did not check in within 15 minutes of the start.`
            : 'You did not check in within 15 minutes of the start. Repeated no-shows limit future bookings.'}
        </p>
      );
  }
}

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 text-muted-foreground" aria-hidden="true">
        {icon}
      </span>
      <div>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-sm">{children}</dd>
      </div>
    </div>
  );
}

export function BookingPage() {
  const { id = '' } = useParams();
  const query = useBooking(id);
  const [searchParams, setSearchParams] = useSearchParams();
  const scannedPass = searchParams.get('pass');

  if (query.isPending) return <PageLoading label="Loading booking…" />;
  if (query.isError) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-10 sm:px-6">
        <FormError error={query.error} title="Could not load this booking" />
        <Link to="/bookings" className="text-sm font-medium text-primary hover:underline">
          ← My bookings
        </Link>
      </div>
    );
  }

  const booking = query.data;
  const isHost = booking.viewerRole === 'HOST';
  const { location } = booking;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Link
        to={isHost ? '/host/bookings' : '/bookings'}
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        ← {isHost ? 'Bookings at your chargers' : 'My bookings'}
      </Link>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {(booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN') && (
            <PlugInMark key={booking.status} />
          )}
          <h1 className="text-2xl font-semibold tracking-tight">{bookingTime(booking)}</h1>
          <Badge variant={BOOKING_STATUS_TONE[booking.status]}>
            {BOOKING_STATUS_LABELS[booking.status]}
          </Badge>
        </div>
        <p className="text-muted-foreground">
          <Link to={`/chargers/${booking.charger.id}`} className="font-medium hover:underline">
            {booking.charger.title}
          </Link>{' '}
          · {booking.charger.locality}, {booking.charger.city}
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 text-sm">
          <StatusMessage booking={booking} />
          <BookingActions booking={booking} />
        </CardContent>
      </Card>

      {scannedPass && isHost && booking.status === 'CONFIRMED' && (
        <ScannedPassCard
          booking={booking}
          token={scannedPass}
          onDone={() => setSearchParams({}, { replace: true })}
        />
      )}
      <CheckInCard booking={booking} />
      <SessionCard booking={booking} />
      <ReviewCard booking={booking} />

      {location && (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>How to get there</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="flex flex-col gap-3">
              <Fact icon={<MapPin className="size-4" />} label="Address">
                {location.addressLine}, {booking.charger.locality}, {booking.charger.city}{' '}
                {location.postalCode}
              </Fact>
              {location.accessInstructions && (
                <Fact icon={<KeyRound className="size-4" />} label="Access notes from the host">
                  {location.accessInstructions}
                </Fact>
              )}
            </dl>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Details</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Fact icon={<Clock className="size-4" />} label="Time (charger’s local time)">
              {bookingTime(booking)}
            </Fact>
            <Fact
              icon={<ReceiptIndianRupee className="size-4" />}
              label={
                booking.pricingModel === 'PER_HOUR' ? 'Estimated amount' : 'Estimated amount (most)'
              }
            >
              {bookingAmount(booking)} · {formatPrice(booking.unitPrice, booking.pricingModel)}
              <span className="block text-xs text-muted-foreground">
                No payment in the app yet; settle as agreed with the host.
              </span>
            </Fact>
            <Fact icon={<Car className="size-4" />} label={isHost ? 'Driver' : 'Your car'}>
              {isHost
                ? `${booking.driver.name}${booking.vehicle ? ` · ${booking.vehicle.nickname}` : ''}`
                : (booking.vehicle?.nickname ?? 'No car selected')}
            </Fact>
            <Fact icon={<Clock className="size-4" />} label="Booked">
              {at(booking.createdAt, booking)}
            </Fact>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>History</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-2 text-sm">
            {booking.events.map((event) => (
              <li key={event.createdAt + event.toStatus} className="flex flex-wrap gap-x-2">
                <span className="text-muted-foreground">{at(event.createdAt, booking)}</span>
                <span className="font-medium">{BOOKING_STATUS_LABELS[event.toStatus]}</span>
                <span className="text-muted-foreground">· {ACTOR_WORDS[event.actorType]}</span>
                {event.note && <span className="w-full text-muted-foreground">“{event.note}”</span>}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <ReportProblem bookingId={booking.id} />
    </div>
  );
}
