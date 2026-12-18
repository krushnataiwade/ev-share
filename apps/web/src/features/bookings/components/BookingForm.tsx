import {
  type ChargerDto,
  estimateBookingAmount,
  formatPaise,
  formatTimeRange,
  MINUTE_MS,
} from '@ev-share/shared';
import { CalendarClock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { FormError, SelectField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { formatDuration } from '@/features/chargers/format';
import { useVehicles } from '@/features/vehicles/hooks';
import { ApiError } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { lengthOptions, startOptions, timeLabel } from '../format';
import { useCreateBooking, useFreeSlots } from '../hooks';

const newKey = () => crypto.randomUUID();

/**
 * Pick a day, a start time and a length from the charger's free time, then book. Prices are
 * estimates: nothing is paid in the app yet.
 */
export function BookingForm({ charger }: { charger: ChargerDto }) {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const slots = useFreeSlots(charger.id);
  const vehicles = useVehicles(user !== null);
  const create = useCreateBooking();

  const days = useMemo(() => (slots.data ? startOptions(slots.data) : []), [slots.data]);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [startChoice, setStartChoice] = useState<number | null>(null);
  const [lengthChoice, setLengthChoice] = useState<number | null>(null);
  const [vehicleChoice, setVehicleChoice] = useState<string | null>(null);
  // One key per attempted booking: a retry of the same request returns the same booking.
  const [attempt, setAttempt] = useState(newKey);

  const day = days.find((d) => d.key === dayKey) ?? days[0];
  const start = day?.starts.includes(startChoice ?? -1) ? startChoice : (day?.starts[0] ?? null);
  const lengths = slots.data && start !== null ? lengthOptions(slots.data, start) : [];
  const length =
    lengthChoice !== null && lengths.includes(lengthChoice)
      ? lengthChoice
      : (lengths.find((m) => m >= 60) ?? lengths[0] ?? null);

  const ownCars = user ? (vehicles.data ?? []) : [];
  const vehicleId = vehicleChoice ?? ownCars.find((v) => v.isDefault)?.id ?? ownCars[0]?.id ?? '';
  const vehicle = ownCars.find((v) => v.id === vehicleId);
  const vehicleMaxKw = vehicle
    ? charger.chargerType === 'AC'
      ? vehicle.maxAcKw
      : vehicle.maxDcKw
    : null;

  const changeSelection = (apply: () => void) => {
    apply();
    setAttempt(newKey());
    create.reset();
  };

  if (user?.id === charger.host.id) {
    return (
      <p className="text-sm text-muted-foreground">
        This is your charger. Drivers book it here; you answer requests under Hosting → Bookings.
      </p>
    );
  }
  if (slots.isPending) return <p className="text-sm text-muted-foreground">Loading free times…</p>;
  if (slots.isError) return <FormError error={slots.error} title="Could not load free times" />;
  if (!day || start === null || length === null) {
    return (
      <p className="text-sm text-muted-foreground">
        No free times in the next 14 days. Check back later.
      </p>
    );
  }

  const tz = slots.data.timezone;
  const end = start + length * MINUTE_MS;
  const amount = estimateBookingAmount({
    pricingModel: charger.pricingModel,
    priceAmount: charger.priceAmount,
    minutes: length,
    chargerPowerKw: charger.powerKw,
    vehicleMaxKw,
  });
  const instant = charger.bookingMode === 'INSTANT';

  const submit = () => {
    if (!user) {
      void navigate(`/login?next=${encodeURIComponent(`/chargers/${charger.id}`)}`);
      return;
    }
    create.mutate(
      {
        input: {
          chargerId: charger.id,
          startAt: new Date(start).toISOString(),
          endAt: new Date(end).toISOString(),
          vehicleId: vehicleId || null,
        },
        key: attempt,
      },
      {
        onSuccess: (booking) => void navigate(`/bookings/${booking.id}`),
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'SLOT_UNAVAILABLE') {
            setAttempt(newKey());
            void slots.refetch();
          }
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Day</legend>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {days.map((option) => (
            <Button
              key={option.key}
              type="button"
              size="sm"
              variant={option.key === day.key ? 'default' : 'outline'}
              aria-pressed={option.key === day.key}
              className="shrink-0"
              onClick={() => changeSelection(() => setDayKey(option.key))}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Start"
          value={start}
          onChange={(e) => changeSelection(() => setStartChoice(Number(e.target.value)))}
          options={day.starts.map((s) => ({ value: s, label: timeLabel(s, tz) }))}
        />
        <SelectField
          label="Length"
          value={length}
          onChange={(e) => changeSelection(() => setLengthChoice(Number(e.target.value)))}
          options={lengths.map((m) => ({ value: m, label: formatDuration(m) }))}
        />
      </div>

      {ownCars.length > 0 && (
        <SelectField
          label="Car"
          value={vehicleId}
          onChange={(e) => changeSelection(() => setVehicleChoice(e.target.value))}
          options={[
            { value: '', label: 'No car selected' },
            ...ownCars.map((v) => ({ value: v.id, label: v.nickname })),
          ]}
          hint="The host sees your name and car; never your phone or email."
        />
      )}

      <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm" aria-live="polite">
        <p className="font-medium">{formatTimeRange(new Date(start), new Date(end), tz)}</p>
        <p className="text-muted-foreground">
          {charger.pricingModel === 'PER_HOUR'
            ? `${formatPaise(amount)} for ${formatDuration(length)}`
            : `Up to ${formatPaise(amount)} if charging at full power the whole time; you pay for the energy used.`}
        </p>
      </div>

      <FormError error={create.error} title="Could not book" />

      <Button type="button" className="w-full" disabled={create.isPending} onClick={submit}>
        <CalendarClock aria-hidden="true" />
        {!user ? 'Sign in to book' : instant ? 'Book now' : 'Send request'}
      </Button>
      <p className="text-xs text-muted-foreground">
        {instant
          ? 'Confirmed at once. '
          : 'The host has up to 12 hours to answer (and always before the start). '}
        No payment is taken in the app; amounts are estimates. The exact address is shared once the
        booking is confirmed.
      </p>
      {!user && (
        <p className="text-xs text-muted-foreground">
          New here?{' '}
          <Link
            to={`/register?next=${encodeURIComponent(`/chargers/${charger.id}`)}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </p>
      )}
    </div>
  );
}
