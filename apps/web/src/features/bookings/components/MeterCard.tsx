import {
  type BookingDto,
  formatPaise,
  type MeterKind,
  type MeterReadingDto,
} from '@ev-share/shared';
import { AlertTriangle, Camera, CheckCircle2, Gauge, Loader2, Sparkles } from 'lucide-react';
import { useId, useState } from 'react';
import { FormError, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { assetUrl } from '@/lib/api';
import { useMeterReadings } from '../hooks';

const KIND_LABEL: Record<MeterKind, string> = { START: 'Start reading', END: 'End reading' };

/**
 * Meter-photo billing: a photo of the energy meter at the start and at the end. The AI reads
 * the number; the driver or host confirms or corrects it, and only confirmed numbers count.
 */
export function MeterCard({ booking }: { booking: BookingDto }) {
  const { meter } = booking;
  const canEdit = booking.status === 'CHECKED_IN' && booking.viewerRole !== 'ADMIN';
  if (!canEdit && !meter.start && !meter.end) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2">
            <Gauge className="size-5 text-primary" aria-hidden="true" />
            Meter reading
          </h2>
        </CardTitle>
        <CardDescription>
          Take a photo of the energy meter before and after charging. AI reads the number, you check
          it, and the bill uses the real units (kWh) used.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <ReadingSlot booking={booking} kind="START" reading={meter.start} canEdit={canEdit} />
          <ReadingSlot
            booking={booking}
            kind="END"
            reading={meter.end}
            canEdit={canEdit && meter.start !== null}
          />
        </div>
        <MeterSummary booking={booking} />
      </CardContent>
    </Card>
  );
}

function MeterSummary({ booking }: { booking: BookingDto }) {
  const { energyKwh, amount, warning } = booking.meter;
  if (warning) {
    return (
      <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {warning}
      </p>
    );
  }
  if (energyKwh === null) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 rounded-lg bg-primary/5 px-4 py-3">
      <p>
        <span className="block text-xs text-muted-foreground">Energy used</span>
        <span className="font-display text-2xl font-semibold">{energyKwh} kWh</span>
      </p>
      {amount !== null ? (
        <p>
          <span className="block text-xs text-muted-foreground">Amount by meter</span>
          <span className="font-display text-2xl font-semibold">{formatPaise(amount)}</span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          This charger is priced by the hour, so the amount stays as booked.
        </p>
      )}
    </div>
  );
}

function ReadingSlot({
  booking,
  kind,
  reading,
  canEdit,
}: {
  booking: BookingDto;
  kind: MeterKind;
  reading: MeterReadingDto | null;
  canEdit: boolean;
}) {
  const inputId = useId();
  const { upload, confirm } = useMeterReadings();
  const [value, setValue] = useState('');
  const [editing, setEditing] = useState(false);
  const busy = upload.isPending || confirm.isPending;
  const shown = editing ? value : (reading?.valueKwh?.toString() ?? value);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    setEditing(false);
    setValue('');
    upload.mutate({ id: booking.id, kind, file });
  };

  return (
    <section aria-label={KIND_LABEL[kind]} className="flex flex-col gap-3 rounded-lg border p-3">
      <h3 className="text-sm font-semibold">{KIND_LABEL[kind]}</h3>
      {reading ? (
        <img
          src={assetUrl(reading.photoUrl)}
          alt={`Meter photo, ${KIND_LABEL[kind].toLowerCase()}`}
          className="h-32 w-full rounded-md bg-muted object-cover"
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {kind === 'END' && !canEdit && booking.status === 'CHECKED_IN'
            ? 'Add the start reading first.'
            : 'No photo yet.'}
        </p>
      )}

      {reading && reading.readBy === 'AI' && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
          {reading.aiValueKwh !== null
            ? `AI read ${reading.aiValueKwh} kWh. Check it against the photo.`
            : (reading.aiNote ?? 'The AI could not read it. Type the number.')}
        </p>
      )}
      {reading?.readBy === 'PERSON' && !editing && (
        <p className="flex items-center gap-1.5 text-sm">
          <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
          <span className="font-semibold">{reading.valueKwh} kWh</span>
          <span className="text-muted-foreground">confirmed</span>
        </p>
      )}

      {canEdit && reading && (reading.readBy === 'AI' || editing) && (
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const number = Number(shown);
            if (shown.trim() === '' || !Number.isFinite(number)) return;
            confirm.mutate(
              { id: booking.id, kind, valueKwh: number },
              { onSuccess: () => setEditing(false) },
            );
          }}
        >
          <TextField
            label="Reading (kWh)"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            className="flex-1"
            value={shown}
            onChange={(event) => {
              setEditing(true);
              setValue(event.target.value);
            }}
          />
          <Button type="submit" disabled={busy || shown.trim() === ''}>
            Confirm
          </Button>
        </form>
      )}

      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant={reading ? 'outline' : 'default'} size="sm" disabled={busy}>
            <label htmlFor={inputId} className="cursor-pointer">
              {upload.isPending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Camera aria-hidden="true" />
              )}
              {upload.isPending ? 'Reading…' : reading ? 'Retake photo' : 'Take meter photo'}
            </label>
          </Button>
          {reading?.readBy === 'PERSON' && !editing && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setValue(reading.valueKwh?.toString() ?? '');
                setEditing(true);
              }}
            >
              Correct
            </Button>
          )}
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              onFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
      )}
      <FormError error={upload.error ?? confirm.error} title="Could not save the reading" />
    </section>
  );
}
