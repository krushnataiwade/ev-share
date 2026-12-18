import type { BookingDto, PageMeta } from '@ev-share/shared';
import { PlugZap } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { FormError } from '@/components/form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { assetUrl } from '@/lib/api';
import { BOOKING_STATUS_LABELS, BOOKING_STATUS_TONE, bookingAmount, bookingTime } from '../format';

export interface Tab<T extends string> {
  value: T;
  label: string;
}

/** Views kept in the address (`?tab=`), so Back and reload keep them. Plain links. */
export function Tabs<T extends string>({
  tabs,
  current,
  label,
}: {
  tabs: readonly Tab<T>[];
  current: T;
  label: string;
}) {
  return (
    <nav aria-label={label} className="flex gap-1 border-b">
      {tabs.map((tab) => (
        <Link
          key={tab.value}
          to={`?tab=${tab.value}`}
          aria-current={tab.value === current ? 'page' : undefined}
          className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

function BookingRow({ booking, extra }: { booking: BookingDto; extra?: ReactNode }) {
  const cover = booking.charger.coverImageUrl;
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
      <Link
        to={`/bookings/${booking.id}`}
        className="flex min-w-0 flex-1 items-center gap-4 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {cover ? (
          <img
            src={assetUrl(cover)}
            alt=""
            className="size-16 shrink-0 rounded-lg border object-cover"
          />
        ) : (
          <span className="grid size-16 shrink-0 place-items-center rounded-lg border bg-primary/5 text-primary">
            <PlugZap className="size-6" aria-hidden="true" />
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-medium">{bookingTime(booking)}</span>
          <span className="truncate text-sm text-muted-foreground">
            {booking.viewerRole === 'HOST' ? `${booking.driver.name} · ` : ''}
            {booking.charger.title}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={BOOKING_STATUS_TONE[booking.status]}>
              {BOOKING_STATUS_LABELS[booking.status]}
            </Badge>
            <span className="text-muted-foreground">{bookingAmount(booking)}</span>
          </span>
        </span>
      </Link>
      {extra}
    </li>
  );
}

/** A page of bookings with Previous/Next, or a friendly empty state. */
export function BookingList({
  query,
  page,
  onPage,
  empty,
  extra,
}: {
  query: {
    data?: { data: BookingDto[]; meta?: PageMeta };
    isPending: boolean;
    isError: boolean;
    error: unknown;
  };
  page: number;
  onPage: (page: number) => void;
  empty: ReactNode;
  extra?: (booking: BookingDto) => ReactNode;
}) {
  if (query.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (query.isError) return <FormError error={query.error} title="Could not load bookings" />;
  const items = query.data?.data ?? [];
  const meta = query.data?.meta;
  if (items.length === 0) return <div className="text-sm text-muted-foreground">{empty}</div>;
  const pages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {items.map((booking) => (
          <BookingRow key={booking.id} booking={booking} extra={extra?.(booking)} />
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-2 text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Previous
          </Button>
          <span className="text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
