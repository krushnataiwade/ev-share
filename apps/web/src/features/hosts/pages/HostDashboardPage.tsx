import { CONNECTORS, type ChargerDto } from '@ev-share/shared';
import { ChevronRight, Inbox, Loader2, MapPin, Plus, PlugZap } from 'lucide-react';
import { Link } from 'react-router';
import { FormError } from '@/components/form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHostBookings } from '@/features/bookings/hooks';
import { assetUrl } from '@/lib/api';
import { ChargerStatusBadge } from '@/features/chargers/components/ChargerStatusBadge';
import { formatPrice } from '@/features/chargers/format';
import { BecomeHostCard } from '../components/BecomeHostCard';
import { EarningsCard } from '../components/EarningsCard';
import { useHostProfile, useIsHost, useMyChargers } from '../hooks';

function ChargerRow({ charger }: { charger: ChargerDto }) {
  const windows = charger.availabilityRules.length;
  const cover = charger.images[0];
  return (
    <li>
      <Link
        to={`/host/chargers/${charger.id}`}
        className="flex items-center gap-4 rounded-lg border bg-card p-4 transition-colors hover:bg-accent/50"
      >
        {cover ? (
          <img
            src={assetUrl(cover.url)}
            alt=""
            loading="lazy"
            className="size-14 shrink-0 rounded-lg border object-cover"
          />
        ) : (
          <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <PlugZap className="size-6" aria-hidden="true" />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium">{charger.title}</span>
            <ChargerStatusBadge status={charger.status} />
          </span>
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden="true" />
            {charger.locality}, {charger.city}
          </span>
          <span className="text-sm text-muted-foreground">
            {charger.chargerType} {charger.powerKw} kW ·{' '}
            {charger.connectorTypes.map((type) => CONNECTORS[type].label).join(', ')} ·{' '}
            {formatPrice(charger.priceAmount, charger.pricingModel)} ·{' '}
            {windows === 0
              ? 'No schedule yet'
              : `${windows} weekly ${windows === 1 ? 'window' : 'windows'}`}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function HostDashboardPage() {
  const isHost = useIsHost();
  const profile = useHostProfile();
  const chargers = useMyChargers();
  const pending = useHostBookings('requests', 1, isHost);
  const requests = pending.data?.meta?.total ?? 0;

  if (!isHost) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">Hosting</h1>
        <BecomeHostCard />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Hosting</h1>
          {profile.data && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              Hosting as {profile.data.displayName}
              {profile.data.verificationStatus !== 'VERIFIED' && (
                <Badge variant="outline">Not verified yet</Badge>
              )}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/host/bookings">
              <Inbox aria-hidden="true" />
              Bookings
              {requests > 0 && <Badge>{requests} to answer</Badge>}
            </Link>
          </Button>
          <Button asChild>
            <Link to="/host/chargers/new">
              <Plus aria-hidden="true" />
              Add a charger
            </Link>
          </Button>
        </div>
      </div>

      <EarningsCard />

      <section className="flex flex-col gap-3" aria-labelledby="my-chargers">
        <h2 id="my-chargers" className="text-lg font-semibold">
          Your chargers
        </h2>
        {chargers.isPending && (
          <div role="status" className="flex justify-center py-10 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            <span className="sr-only">Loading your chargers…</span>
          </div>
        )}
        {chargers.isError && (
          <FormError error={chargers.error} title="Could not load your chargers" />
        )}
        {chargers.data?.length === 0 && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
            <PlugZap className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">No chargers yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Add your charger in four short steps. It stays a private draft until you publish it.
            </p>
            <Button asChild variant="outline">
              <Link to="/host/chargers/new">Add your first charger</Link>
            </Button>
          </div>
        )}
        {chargers.data && chargers.data.length > 0 && (
          <ul className="flex flex-col gap-3">
            {chargers.data.map((charger) => (
              <ChargerRow key={charger.id} charger={charger} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
