import { AMENITY_LABELS, type ChargerDto, CONNECTORS } from '@ev-share/shared';
import { CheckCircle2, EyeOff, Loader2, Lock, Pencil, Rocket } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, useParams } from 'react-router';
import { FormError } from '@/components/form';
import { PageLoading } from '@/components/PageLoading';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { BlocksEditor } from '@/features/bookings/components/BlocksEditor';
import { ChargerPhotos } from '../components/ChargerPhotos';
import { ChargerStatusBadge } from '../components/ChargerStatusBadge';
import { LoadGuardCard } from '../components/LoadGuardCard';
import { SafetyChecklist } from '../components/SafetyChecklist';
import { ScheduleEditor } from '../components/ScheduleEditor';
import { formatDuration, formatPrice } from '../format';
import { SAFETY_CHECKS } from '../safety';
import {
  useCharger,
  useConfirmAvailability,
  useDeactivateCharger,
  usePublishCharger,
  useSetAvailabilityRules,
} from '../hooks';

const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function DetailsCard({ charger }: { charger: ChargerDto }) {
  const p = charger.privateDetails;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Details</h2>
        </CardTitle>
        <CardAction>
          <Button asChild variant="outline" size="sm">
            <Link to={`/host/chargers/${charger.id}/edit`}>
              <Pencil aria-hidden="true" />
              Edit
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Charger">
            {charger.chargerType} · {charger.powerKw} kW
          </Detail>
          <Detail label="Connectors">
            {charger.connectorTypes.map((type) => CONNECTORS[type].label).join(', ')}
          </Detail>
          <Detail label="Price">{formatPrice(charger.priceAmount, charger.pricingModel)}</Detail>
          <Detail label="Bookings">
            {charger.bookingMode === 'INSTANT' ? 'Instant' : 'You approve each request'} ·{' '}
            {formatDuration(charger.minBookingMinutes)}–{formatDuration(charger.maxBookingMinutes)}
          </Detail>
          <Detail label="Public area">
            {charger.locality}, {charger.city}, {charger.state}
          </Detail>
          {p && (
            <Detail label="Exact address (private)">
              <span className="flex items-start gap-1.5">
                <Lock
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                {p.addressLine}, {p.postalCode}
              </span>
            </Detail>
          )}
          {charger.amenities.length > 0 && (
            <Detail label="Amenities">
              {charger.amenities.map((amenity) => AMENITY_LABELS[amenity]).join(', ')}
            </Detail>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}

function PublishCard({ charger }: { charger: ChargerDto }) {
  const publish = usePublishCharger();
  const deactivate = useDeactivateCharger();
  const confirm = useConfirmAvailability();
  const error = publish.error ?? deactivate.error ?? confirm.error;
  const hasSchedule = charger.availabilityRules.length > 0;
  const [checks, setChecks] = useState<boolean[]>([]);
  const safe = SAFETY_CHECKS.every((_, i) => checks[i]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Visibility</h2>
        </CardTitle>
        <CardDescription>
          {charger.status === 'ACTIVE' &&
            'Published: drivers can find this charger and request bookings.'}
          {charger.status === 'DRAFT' && 'Draft: only you can see this charger.'}
          {charger.status === 'INACTIVE' && 'Hidden: drivers cannot find or book it.'}
          {charger.status === 'SUSPENDED' &&
            'Suspended by EV Share. Contact support to have it reviewed.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <FormError error={error} title="That did not work" />
        {(charger.status === 'DRAFT' || charger.status === 'INACTIVE') && (
          <div className="flex flex-col gap-3">
            <SafetyChecklist checked={checks} onChange={setChecks} />
            <Button
              onClick={() => publish.mutate(charger.id)}
              disabled={publish.isPending || !hasSchedule || !safe}
              className="self-start"
            >
              {publish.isPending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Rocket aria-hidden="true" />
              )}
              Publish
            </Button>
            {!hasSchedule && (
              <p className="text-sm text-muted-foreground">Save a weekly schedule first.</p>
            )}
            {hasSchedule && !safe && (
              <p className="text-sm text-muted-foreground">Tick every safety check to publish.</p>
            )}
          </div>
        )}
        {charger.status === 'ACTIVE' && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {charger.hostConfirmedAvailableAt
                ? `You last confirmed it is available on ${dateTime.format(new Date(charger.hostConfirmedAvailableAt))}.`
                : 'You have not confirmed availability yet.'}{' '}
              Confirming regularly raises drivers’ confidence that the charger works.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => confirm.mutate(charger.id)}
                disabled={confirm.isPending}
              >
                {confirm.isPending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 aria-hidden="true" />
                )}
                Still available as listed
              </Button>
              <Button
                variant="ghost"
                onClick={() => deactivate.mutate(charger.id)}
                disabled={deactivate.isPending}
              >
                {deactivate.isPending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <EyeOff aria-hidden="true" />
                )}
                Hide from drivers
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ManageChargerPage() {
  const { id = '' } = useParams();
  const charger = useCharger(id);
  const setRules = useSetAvailabilityRules();

  if (charger.isPending) return <PageLoading label="Loading charger…" />;
  if (charger.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <FormError error={charger.error} title="Could not load this charger" />
      </div>
    );
  }
  const data = charger.data;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <Link
          to="/host"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          ← Hosting
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{data.title}</h1>
          <ChargerStatusBadge status={data.status} />
        </div>
      </div>

      <PublishCard charger={data} />

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Weekly schedule</h2>
          </CardTitle>
          <CardDescription>
            When drivers can book. This is your plan, not a live status; bookings fill it in.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ScheduleEditor
            key={data.id}
            initialRules={data.availabilityRules}
            timezone={data.timezone}
            pending={setRules.isPending}
            error={setRules.error}
            onSave={(rules, onSaved) =>
              setRules.mutate({ id: data.id, rules }, { onSuccess: onSaved })
            }
          />
        </CardContent>
      </Card>

      <LoadGuardCard key={`${data.id}-${data.loadGuard ? 'on' : 'off'}`} charger={data} />

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Closed times</h2>
          </CardTitle>
          <CardDescription>
            Holidays or repairs: drivers cannot book these times. Existing bookings are not touched;
            cancel those first.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <BlocksEditor chargerId={data.id} timezone={data.timezone} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Photos</h2>
          </CardTitle>
          <CardDescription>Shown on your listing. The first photo is the cover.</CardDescription>
        </CardHeader>
        <CardContent>
          <ChargerPhotos charger={data} />
        </CardContent>
      </Card>

      <DetailsCard charger={data} />
    </div>
  );
}
