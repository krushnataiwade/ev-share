import { formatInstant, type GatePassDto, type GatePassStatus } from '@ev-share/shared';
import { useQuery } from '@tanstack/react-query';
import { cn } from 'cn';
import { BadgeCheck, CircleSlash, Clock, Hourglass } from 'lucide-react';
import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { FormError } from '@/components/form';
import { PageLoading } from '@/components/PageLoading';
import { bookingsApi } from '../api';

const BANNERS: Record<GatePassStatus, { title: string; tone: string; icon: ReactNode }> = {
  VALID_NOW: {
    title: 'Valid now: let them in',
    tone: 'bg-emerald-600 text-white',
    icon: <BadgeCheck className="size-10" aria-hidden="true" />,
  },
  UPCOMING: {
    title: 'Not yet valid',
    tone: 'bg-amber-400 text-amber-950',
    icon: <Hourglass className="size-10" aria-hidden="true" />,
  },
  EXPIRED: {
    title: 'Expired',
    tone: 'bg-slate-600 text-white',
    icon: <Clock className="size-10" aria-hidden="true" />,
  },
  NOT_VALID: {
    title: 'Not valid',
    tone: 'bg-red-600 text-white',
    icon: <CircleSlash className="size-10" aria-hidden="true" />,
  },
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b py-3 last:border-b-0">
      <dt className="text-xs tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="text-lg font-medium">{children}</dd>
    </div>
  );
}

/** What the guard sees: big, plain, and readable at arm's length. Refreshes every minute. */
export function GatePassPage() {
  const { id = '', signature = '' } = useParams();
  const query = useQuery({
    queryKey: ['gate-pass', id, signature],
    queryFn: () => bookingsApi.gatePass(id, signature),
    refetchInterval: 60_000,
    retry: false,
  });

  if (query.isPending) return <PageLoading label="Checking the gate pass…" />;
  if (query.isError) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <FormError error={query.error} title="This gate pass could not be opened" />
      </div>
    );
  }
  const pass: GatePassDto = query.data;
  const banner = BANNERS[pass.status];
  const at = (iso: string) => formatInstant(new Date(iso), pass.timezone);

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 px-4 py-6">
      <p className="text-center text-sm font-medium text-muted-foreground">EV Share · Gate pass</p>
      <div
        role="status"
        className={cn('flex items-center gap-4 rounded-2xl px-5 py-6 shadow-sm', banner.tone)}
      >
        {banner.icon}
        <div>
          <h1 className="text-2xl font-bold">{banner.title}</h1>
          <p className="text-sm opacity-90">
            {pass.status === 'UPCOMING' && `From ${at(pass.validFrom)}`}
            {pass.status === 'VALID_NOW' && `Until ${at(pass.validUntil)}`}
            {pass.status === 'EXPIRED' && `Ended ${at(pass.validUntil)}`}
            {pass.status === 'NOT_VALID' && 'This booking was cancelled or is not on.'}
          </p>
        </div>
      </div>

      <dl className="rounded-2xl border bg-card px-5 shadow-sm">
        {pass.registrationNumber && (
          <Row label="Vehicle number">
            <span className="font-mono text-2xl tracking-wider">{pass.registrationNumber}</span>
          </Row>
        )}
        {pass.vehicle && <Row label="Vehicle">{pass.vehicle}</Row>}
        <Row label="Driver">{pass.driverFirstName}</Row>
        <Row label="Visiting">
          {pass.hostName} · {pass.chargerTitle}
          <span className="block text-sm font-normal text-muted-foreground">
            {pass.locality}, {pass.city}
          </span>
        </Row>
        <Row label="Booked time">
          {at(pass.startAt)} – {at(pass.endAt)}
        </Row>
      </dl>
      <p className="text-center text-xs text-muted-foreground">
        The pass opens 15 minutes before the booking and closes when it ends.
      </p>
    </div>
  );
}
