import { BOOKING_SCOPES, type BookingScope } from '@ev-share/shared';
import { Link, useSearchParams } from 'react-router';
import { BookingList, type Tab, Tabs } from '../components/BookingList';
import { useMyBookings } from '../hooks';

const TABS: readonly Tab<BookingScope>[] = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
];

const isScope = (value: string | null): value is BookingScope =>
  (BOOKING_SCOPES as readonly string[]).includes(value ?? '');

/** The driver's bookings: upcoming (soonest first) and past. */
export function MyBookingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab');
  const scope: BookingScope = isScope(tab) ? tab : 'upcoming';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = useMyBookings(scope, page);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">My bookings</h1>
      <Tabs label="Bookings" tabs={TABS} current={scope} />
      <div>
        <BookingList
          query={query}
          page={page}
          onPage={(next) => setParams({ tab: scope, page: String(next) })}
          empty={
            scope === 'upcoming' ? (
              <p>
                No upcoming bookings.{' '}
                <Link to="/find" className="font-medium text-primary hover:underline">
                  Find a charger
                </Link>
              </p>
            ) : (
              <p>No past bookings yet.</p>
            )
          }
        />
      </div>
    </div>
  );
}
