import { HOST_BOOKING_SCOPES, type HostBookingScope } from '@ev-share/shared';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { BookingList, type Tab, Tabs } from '../components/BookingList';
import { useBookingAction, useHostBookings } from '../hooks';

const TABS: readonly Tab<HostBookingScope>[] = [
  { value: 'requests', label: 'Requests' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
];

const isScope = (value: string | null): value is HostBookingScope =>
  (HOST_BOOKING_SCOPES as readonly string[]).includes(value ?? '');

/** Bookings at the host's chargers: requests to answer, upcoming visits, history. */
export function HostBookingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab');
  const scope: HostBookingScope = isScope(tab) ? tab : 'requests';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = useHostBookings(scope, page);
  const action = useBookingAction();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-1">
        <Link to="/host" className="text-sm font-medium text-primary hover:underline">
          ← Hosting
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Bookings at your chargers</h1>
      </div>
      <Tabs label="Bookings" tabs={TABS} current={scope} />
      <div>
        <BookingList
          query={query}
          page={page}
          onPage={(next) => setParams({ tab: scope, page: String(next) })}
          empty={
            <p>
              {scope === 'requests'
                ? 'No requests waiting for you.'
                : scope === 'upcoming'
                  ? 'No upcoming bookings.'
                  : 'No past bookings yet.'}
            </p>
          }
          extra={(booking) =>
            booking.status === 'PENDING' && (
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  disabled={action.isPending}
                  onClick={() => action.mutate({ id: booking.id, action: 'approve' })}
                >
                  Accept
                </Button>
                <Button size="sm" variant="outline" asChild>
                  {/* Declining can carry a note, so it happens on the booking page. */}
                  <Link to={`/bookings/${booking.id}`}>Decline…</Link>
                </Button>
              </div>
            )
          }
        />
        {action.isError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {action.error instanceof Error ? action.error.message : 'That did not work.'}
          </p>
        )}
      </div>
    </div>
  );
}
