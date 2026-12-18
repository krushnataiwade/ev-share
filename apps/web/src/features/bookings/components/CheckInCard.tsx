import { type BookingDto, formatInstant } from '@ev-share/shared';
import { QrCode as QrIcon } from 'lucide-react';
import { useState } from 'react';
import { FormError, TextareaField, TextField } from '@/components/form';
import { QrCode } from '@/components/QrCode';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fieldErrors } from '@/lib/api';
import { useNow } from '@/lib/useNow';
import { checkInPhase, passLink } from '../checkIn';
import { useBookingStep, usePass } from '../hooks';

const at = (iso: string, booking: BookingDto) =>
  formatInstant(new Date(iso), booking.charger.timezone);

/** Check-in for a confirmed booking: the driver's pass, or the host's code entry. */
export function CheckInCard({ booking }: { booking: BookingDto }) {
  const now = useNow();
  if (booking.status !== 'CONFIRMED' || booking.viewerRole === 'ADMIN') return null;
  const isHost = booking.viewerRole === 'HOST';
  const phase = checkInPhase(booking, now);
  const leadMinutes = Math.round(
    (Date.parse(booking.startAt) - Date.parse(booking.checkInOpensAt)) / 60_000,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Check-in</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {phase === 'before' && (
          <p>
            Check-in opens at {at(booking.checkInOpensAt, booking)}, {leadMinutes} minutes before
            the start, and closes at {at(booking.checkInClosesAt, booking)}.{' '}
            {isHost
              ? `${booking.driver.name} will show you a QR code or tell you a 6-digit code.`
              : 'Your check-in pass appears here then.'}
          </p>
        )}
        {phase === 'closed' && <p>Check-in has closed for this booking.</p>}
        {phase === 'open' &&
          (isHost ? <HostCheckIn booking={booking} /> : <DriverCheckIn booking={booking} />)}
      </CardContent>
    </Card>
  );
}

function DriverCheckIn({ booking }: { booking: BookingDto }) {
  const pass = usePass();
  const { checkIn } = useBookingStep();
  const data = pass.data;

  return (
    <>
      {data ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <QrCode
            value={passLink(booking.id, data.token)}
            label="Check-in QR code"
            className="size-56 rounded-md border"
          />
          <p>The host scans this with their phone camera, or you read out the code:</p>
          <p
            className="font-mono text-3xl font-semibold tracking-widest"
            aria-label={`Check-in code ${data.code.split('').join(' ')}`}
          >
            {data.code.slice(0, 3)} {data.code.slice(3)}
          </p>
          <p className="text-xs text-muted-foreground">
            Valid until {at(data.expiresAt, booking)}. Opening a new pass replaces this one.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              disabled={checkIn.isPending}
              onClick={() => checkIn.mutate({ id: booking.id, input: { token: data.token } })}
            >
              Check in myself
            </Button>
            <Button
              variant="outline"
              disabled={pass.isPending}
              onClick={() => pass.mutate(booking.id)}
            >
              New pass
            </Button>
          </div>
          <FormError error={checkIn.error ?? pass.error} />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p>
            At the charger, open your pass and show it to the host. If the host is not there, check
            in yourself.
          </p>
          <Button
            className="self-start"
            disabled={pass.isPending}
            onClick={() => pass.mutate(booking.id)}
          >
            <QrIcon aria-hidden="true" />
            Open check-in pass
          </Button>
          <FormError error={pass.error} />
        </div>
      )}
      <AccessProblem booking={booking} />
    </>
  );
}

function HostCheckIn({ booking }: { booking: BookingDto }) {
  const [code, setCode] = useState('');
  const { checkIn } = useBookingStep();
  const codeError = fieldErrors(checkIn.error).find((problem) => problem.path === 'code')?.message;

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        checkIn.mutate({ id: booking.id, input: { code: code.replace(/\s/g, '') } });
      }}
    >
      <p>
        When {booking.driver.name} arrives, scan their QR code with your phone camera, or enter the
        6-digit code they tell you.
      </p>
      <TextField
        label="Check-in code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        className="max-w-48"
        value={code}
        error={codeError}
        onChange={(event) => setCode(event.target.value)}
      />
      {!codeError && <FormError error={checkIn.error} />}
      <Button type="submit" className="self-start" disabled={checkIn.isPending}>
        Check in {booking.driver.name}
      </Button>
    </form>
  );
}

/** The host scanned the driver's QR code and opened this page with `?pass=`. */
export function ScannedPassCard({
  booking,
  token,
  onDone,
}: {
  booking: BookingDto;
  token: string;
  onDone: () => void;
}) {
  const { checkIn } = useBookingStep();
  return (
    <Card className="border-primary">
      <CardContent className="flex flex-col gap-3 text-sm">
        <p className="font-medium">You scanned {booking.driver.name}’s check-in pass.</p>
        <FormError error={checkIn.error} title="Check-in did not work" />
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={checkIn.isPending}
            onClick={() =>
              checkIn.mutate({ id: booking.id, input: { token } }, { onSuccess: onDone })
            }
          >
            Check in {booking.driver.name}
          </Button>
          <Button variant="outline" onClick={onDone}>
            Not now
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function AccessProblem({ booking }: { booking: BookingDto }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const { reportAccessFailure } = useBookingStep();

  if (!open) {
    return (
      <button
        type="button"
        className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
        onClick={() => setOpen(true)}
      >
        Could not get to the charger?
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <p>
        If the gate was locked, nobody answered or the charger did not work, report it. The booking
        is cancelled and it counts against the charger, not against you.
      </p>
      <TextareaField
        label="What went wrong?"
        value={note}
        maxLength={500}
        rows={2}
        onChange={(event) => setNote(event.target.value)}
      />
      <FormError error={reportAccessFailure.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          disabled={reportAccessFailure.isPending || note.trim().length < 5}
          onClick={() => reportAccessFailure.mutate({ id: booking.id, note: note.trim() })}
        >
          Report and cancel booking
        </Button>
        <Button variant="outline" onClick={() => setOpen(false)}>
          Back
        </Button>
      </div>
    </div>
  );
}
