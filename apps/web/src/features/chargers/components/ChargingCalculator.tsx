import {
  type ChargerDto,
  type ChargingEstimate,
  CONNECTORS,
  estimateCharging,
  formatPaise,
  type VehicleDto,
} from '@ev-share/shared';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Info } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { FieldShell } from '@/components/form';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { vehiclesApi } from '@/features/vehicles/api';
import { vehicleKeys } from '@/features/vehicles/hooks';
import { useAuthStore } from '@/stores/auth';
import { formatDuration } from '../format';

const CUSTOM = 'custom';
/** Typical values when no car is chosen: a mid-size Indian EV. */
const DEFAULT_BATTERY_KWH = 40;
const DEFAULT_CAR_KW = { AC: 7.2, DC: 50 } as const;

/** What the car accepts on this charger type; null means it cannot use it (no DC charging). */
function carLimitFor(vehicle: VehicleDto, chargerType: ChargerDto['chargerType']) {
  return chargerType === 'AC' ? vehicle.maxAcKw : vehicle.maxDcKw;
}

const sharesConnector = (vehicle: VehicleDto, charger: ChargerDto) =>
  vehicle.connectorTypes.some((type) => charger.connectorTypes.includes(type));

function Percent({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <span className="text-sm tabular-nums">{value}%</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={5}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="accent-primary"
      />
    </div>
  );
}

/** Charging time and cost at this charger, from the shared estimator (PROJECT_CONTEXT §9). */
export function ChargingCalculator({ charger }: { charger: ChargerDto }) {
  const signedIn = useAuthStore((s) => s.status === 'authenticated');
  const vehicles = useQuery({
    queryKey: vehicleKeys.all,
    queryFn: vehiclesApi.list,
    enabled: signedIn,
  });
  const garage = signedIn ? (vehicles.data ?? []) : [];

  // null: the default car if there is one, else typed-in values.
  const [choice, setChoice] = useState<string | null>(null);
  const [batteryText, setBatteryText] = useState(String(DEFAULT_BATTERY_KWH));
  const [carKwText, setCarKwText] = useState(String(DEFAULT_CAR_KW[charger.chargerType]));
  const [start, setStart] = useState(20);
  const [target, setTarget] = useState(80);

  const vehicle =
    choice === CUSTOM
      ? undefined
      : choice === null
        ? (garage.find((v) => v.isDefault) ?? garage[0])
        : garage.find((v) => v.id === choice);

  const battery = vehicle ? vehicle.batteryCapacityKwh : Number(batteryText);
  const carKw = vehicle ? carLimitFor(vehicle, charger.chargerType) : Number(carKwText);
  const batteryError =
    !vehicle && !(battery >= 1 && battery <= 250) ? 'Enter 1 to 250 kWh' : undefined;
  const carKwError =
    !vehicle && !(carKw !== null && carKw > 0 && carKw <= 1000)
      ? 'Enter the car’s limit in kW'
      : undefined;

  let estimate: ChargingEstimate | null = null;
  if (!batteryError && !carKwError && carKw !== null && start < target) {
    estimate = estimateCharging({
      batteryCapacityKwh: battery,
      startSocPct: start,
      targetSocPct: target,
      chargerPowerKw: charger.powerKw,
      vehicleMaxKw: carKw,
      chargerType: charger.chargerType,
      pricingModel: charger.pricingModel,
      unitPricePaise: charger.priceAmount,
      minBookingMinutes: charger.minBookingMinutes,
      maxBookingMinutes: charger.maxBookingMinutes,
    });
  }

  const incompatible = vehicle && !sharesConnector(vehicle, charger);
  const noDc = vehicle && carKw === null;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {garage.length > 0 && (
          <FieldShell label="Your car" className="sm:col-span-2">
            {(control) => (
              <NativeSelect
                {...control}
                wrapperClassName="w-full"
                value={vehicle ? vehicle.id : CUSTOM}
                onChange={(event) => setChoice(event.target.value)}
              >
                {garage.map((v) => (
                  <NativeSelectOption key={v.id} value={v.id}>
                    {v.nickname} · {v.batteryCapacityKwh} kWh
                  </NativeSelectOption>
                ))}
                <NativeSelectOption value={CUSTOM}>Another car (enter details)</NativeSelectOption>
              </NativeSelect>
            )}
          </FieldShell>
        )}
        {!vehicle && (
          <>
            <FieldShell label="Battery (kWh)" error={batteryError}>
              {(control) => (
                <Input
                  {...control}
                  inputMode="decimal"
                  value={batteryText}
                  onChange={(event) => setBatteryText(event.target.value)}
                />
              )}
            </FieldShell>
            <FieldShell
              label={`Car’s max ${charger.chargerType} power (kW)`}
              error={carKwError}
              hint={charger.chargerType === 'AC' ? 'Its onboard charger limit' : 'Its DC peak'}
            >
              {(control) => (
                <Input
                  {...control}
                  inputMode="decimal"
                  value={carKwText}
                  onChange={(event) => setCarKwText(event.target.value)}
                />
              )}
            </FieldShell>
          </>
        )}
        <Percent label="Charge now" value={start} min={0} max={95} onChange={setStart} />
        <Percent label="Charge to" value={target} min={5} max={100} onChange={setTarget} />
      </div>

      {!signedIn && (
        <p className="text-xs text-muted-foreground">
          <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>{' '}
          to use the cars saved in your account.
        </p>
      )}

      {incompatible && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {vehicle.nickname} uses{' '}
          {vehicle.connectorTypes.map((type) => CONNECTORS[type].label).join(', ')}; this charger
          offers {charger.connectorTypes.map((type) => CONNECTORS[type].label).join(', ')}.
        </p>
      )}
      {noDc && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {vehicle.nickname} has no DC charging saved, so it cannot use this DC charger.
        </p>
      )}
      {start >= target && (
        <p className="text-sm text-destructive">Choose a target above the current charge.</p>
      )}

      {estimate && !noDc && (
        <div className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-4" aria-live="polite">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="col-span-2 flex flex-col gap-0.5 sm:col-span-1">
              <dt className="text-xs text-muted-foreground">Estimated cost</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {formatPaise(estimate.costPaise)}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Charging time</dt>
              <dd className="font-medium tabular-nums">
                {formatDuration(estimate.chargingMinutes)}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Book for</dt>
              <dd className="font-medium tabular-nums">
                {formatDuration(estimate.suggestedBookingMinutes)}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Energy from the grid</dt>
              <dd className="font-medium tabular-nums">
                {estimate.energyFromGridKwh.toFixed(1)} kWh
              </dd>
            </div>
          </dl>

          <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
            {estimate.assumptions.limitedBy === 'vehicle' && (
              <li>
                Your car limits charging to {estimate.effectivePowerKw} kW (the charger offers{' '}
                {charger.powerKw} kW).
              </li>
            )}
            {estimate.exceedsMaxBooking && (
              <li className="font-medium text-warning-foreground">
                This charge needs longer than the longest booking here (
                {formatDuration(charger.maxBookingMinutes)}); the cost is for the full booking.
              </li>
            )}
            <li>
              {charger.pricingModel === 'PER_HOUR'
                ? 'Priced per hour: you pay for the booked time, rounded up to 30-minute slots.'
                : 'Priced per kWh: EV Share cannot meter private chargers, so the energy and cost are estimates.'}
            </li>
            <li>
              Assumes {Math.round(estimate.assumptions.efficiency * 100)}% charging efficiency and
              half power above {estimate.assumptions.taperStartPct}%.
            </li>
          </ul>
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {estimate.disclaimer}
          </p>
        </div>
      )}
    </div>
  );
}
