import {
  type BookingDto,
  formatInstant,
  formatPaise,
  type SessionDto,
  type SessionEndReason,
} from '@ev-share/shared';
import { Zap } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { FormError, SelectField, TextField } from '@/components/form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDuration } from '@/features/chargers/format';
import { fieldErrors } from '@/lib/api';
import { useBookingStep } from '../hooks';

const END_REASONS: Record<SessionEndReason, string> = {
  USER_STOPPED: 'Stopped by the driver',
  TARGET_REACHED: 'Target charge reached',
  BOOKING_ENDED: 'Booked time ended',
  CHECKED_OUT: 'Ended at check-out',
};

const SPEEDS = [
  { value: 1, label: 'Real time' },
  { value: 10, label: 'Demo: 10× faster' },
  { value: 60, label: 'Demo: 60× faster (1 hour per minute)' },
];

const number = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const at = (iso: string, booking: BookingDto) =>
  formatInstant(new Date(iso), booking.charger.timezone);

/** Shown on every session screen (PROJECT_CONTEXT §13). */
export function SimulationNotice() {
  return (
    <p
      role="note"
      className="rounded-md border border-dashed border-amber-500/60 bg-amber-500/10 px-3 py-2 text-xs font-medium"
    >
      SIMULATION: EV Share is not controlling or measuring this charger. The numbers are calculated
      from the charger’s and the car’s power.
    </p>
  );
}

/** The simulated charging session and check-out, once the driver has checked in. */
export function SessionCard({ booking }: { booking: BookingDto }) {
  if (!booking.session && booking.status !== 'CHECKED_IN') return null;
  const isDriver = booking.viewerRole === 'DRIVER';

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Charging</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <SimulationNotice />
        {booking.session ? (
          <SessionProgress booking={booking} session={booking.session} />
        ) : isDriver ? (
          <StartSession booking={booking} />
        ) : (
          <p>Waiting for {booking.driver.name} to start charging.</p>
        )}
        {booking.status === 'CHECKED_IN' && booking.viewerRole !== 'ADMIN' && (
          <CheckOut booking={booking} />
        )}
      </CardContent>
    </Card>
  );
}

function StartSession({ booking }: { booking: BookingDto }) {
  const vehicle = booking.vehicle;
  const [start, setStart] = useState('20');
  const [target, setTarget] = useState('80');
  const [speed, setSpeed] = useState('1');
  const { startSession } = useBookingStep();
  const problems = fieldErrors(startSession.error);
  const errorFor = (path: string) => problems.find((problem) => problem.path === path)?.message;

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        startSession.mutate({
          id: booking.id,
          input: {
            simulationSpeed: Number(speed) as 1 | 10 | 60,
            ...(vehicle && { startSocPct: Number(start), targetSocPct: Number(target) }),
          },
        });
      }}
    >
      <p>
        {vehicle
          ? `Plug in, then enter ${vehicle.nickname}’s charge now and the charge you want.`
          : 'No vehicle on this booking, so the simulation shows energy and time only.'}
      </p>
      {vehicle && (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Charge now (%)"
            type="number"
            inputMode="numeric"
            min={0}
            max={99}
            value={start}
            error={errorFor('startSocPct')}
            onChange={(event) => setStart(event.target.value)}
          />
          <TextField
            label="Charge wanted (%)"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            value={target}
            error={errorFor('targetSocPct')}
            onChange={(event) => setTarget(event.target.value)}
          />
        </div>
      )}
      <SelectField
        label="Simulation speed"
        options={SPEEDS}
        value={speed}
        error={errorFor('simulationSpeed')}
        onChange={(event) => setSpeed(event.target.value)}
      />
      {problems.length === 0 && <FormError error={startSession.error} />}
      <Button type="submit" className="self-start" disabled={startSession.isPending}>
        Start charging (simulated)
      </Button>
    </form>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function SessionProgress({ booking, session }: { booking: BookingDto; session: SessionDto }) {
  const { stopSession } = useBookingStep();
  const { progress, battery } = session;
  const active = session.status === 'ACTIVE';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={active ? 'default' : 'secondary'}>{active ? 'Charging' : 'Ended'}</Badge>
        <span className="text-muted-foreground">
          {session.simulationSpeed === 1 ? 'Real time' : `Demo speed ${session.simulationSpeed}×`}
        </span>
      </div>

      {battery && progress.socPct !== null && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between gap-2">
            <span className="font-medium">Battery {number(progress.socPct)}%</span>
            <span className="text-muted-foreground">
              {battery.startSocPct}% → {battery.targetSocPct}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Battery charge"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.socPct}
            className="relative h-4 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="relative h-full overflow-hidden rounded-full bg-primary transition-[width] duration-700"
              style={{ width: `${progress.socPct}%` }}
            >
              {active && (
                <span className="ev-shimmer absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent" />
              )}
            </div>
            {active && (
              <Zap
                className="ev-glow absolute top-1/2 left-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 fill-amber-300 text-amber-500"
                aria-hidden="true"
              />
            )}
          </div>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-3">
        <Stat label="Energy from the grid">{number(progress.energyFromGridKwh)} kWh</Stat>
        <Stat label="Charging time">{formatDuration(progress.simulatedMinutes)}</Stat>
        <Stat label="Power (assumed)">{number(session.assumedPowerKw)} kW</Stat>
        <Stat label="Simulated amount">
          {formatPaise(progress.amount)}
          <span className="block text-xs font-normal text-muted-foreground">
            {booking.pricingModel === 'PER_HOUR' ? 'For the booked time. ' : ''}No payment taken.
          </span>
        </Stat>
      </dl>

      <p className="text-muted-foreground">
        {active
          ? `Stops by itself at ${at(session.finishesAt, booking)} at the latest.`
          : `${session.endReason ? END_REASONS[session.endReason] : 'Ended'} at ${at(session.endedAt ?? session.finishesAt, booking)}.`}
      </p>

      {active && booking.viewerRole === 'DRIVER' && (
        <Button
          variant="outline"
          className="self-start"
          disabled={stopSession.isPending}
          onClick={() => stopSession.mutate(booking.id)}
        >
          Stop charging
        </Button>
      )}
      <FormError error={stopSession.error} />
    </div>
  );
}

function CheckOut({ booking }: { booking: BookingDto }) {
  const { checkOut } = useBookingStep();
  const isHost = booking.viewerRole === 'HOST';
  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <p>
        {isHost
          ? `Check ${booking.driver.name} out when they leave.`
          : 'Check out when you unplug and leave. This ends the booking.'}
      </p>
      <Button
        variant="secondary"
        className="self-start"
        disabled={checkOut.isPending}
        onClick={() => checkOut.mutate(booking.id)}
      >
        Check out
      </Button>
      <FormError error={checkOut.error} />
    </div>
  );
}
