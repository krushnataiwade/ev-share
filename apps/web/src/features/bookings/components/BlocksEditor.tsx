import {
  DAY_MINUTES,
  formatTimeRange,
  SLOT_MINUTES,
  zonedDateKey,
  zonedTimeToUtc,
} from '@ev-share/shared';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FormError, SelectField, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { formatMinutes } from '@/features/chargers/format';
import { fieldErrors } from '@/lib/api';
import { useBlockMutations, useBlocks } from '../hooks';

const TIMES = Array.from({ length: DAY_MINUTES / SLOT_MINUTES + 1 }, (_, i) => i * SLOT_MINUTES);
const timeOptions = (includeMidnight: boolean) =>
  TIMES.filter((m) => includeMidnight || m < DAY_MINUTES).map((m) => ({
    value: m,
    label: m === DAY_MINUTES ? 'Midnight (end of day)' : formatMinutes(m),
  }));

/**
 * One-off closed times (holidays, repairs) on top of the weekly schedule. Times are in the
 * charger's time zone. Times with bookings cannot be closed: cancel those first.
 */
export function BlocksEditor({ chargerId, timezone }: { chargerId: string; timezone: string }) {
  const blocks = useBlocks(chargerId);
  const { add, remove } = useBlockMutations(chargerId);
  const today = zonedDateKey(new Date(), timezone);
  const [fromDay, setFromDay] = useState(today);
  const [fromMinute, setFromMinute] = useState(18 * 60);
  const [toDay, setToDay] = useState(today);
  const [toMinute, setToMinute] = useState(22 * 60);
  const [reason, setReason] = useState('');

  const errors = Object.fromEntries(fieldErrors(add.error).map((e) => [e.path, e.message]));
  const submit = () =>
    add.mutate(
      {
        startAt: zonedTimeToUtc(fromDay, fromMinute, timezone).toISOString(),
        endAt: zonedTimeToUtc(toDay, toMinute, timezone).toISOString(),
        reason: reason.trim() || null,
      },
      { onSuccess: () => setReason('') },
    );

  return (
    <div className="flex flex-col gap-5">
      {blocks.isError && <FormError error={blocks.error} title="Could not load closed times" />}
      {blocks.data && blocks.data.length === 0 && (
        <p className="text-sm text-muted-foreground">No closed times planned.</p>
      )}
      {blocks.data && blocks.data.length > 0 && (
        <ul className="flex flex-col gap-2">
          {blocks.data.map((block) => (
            <li
              key={block.id}
              className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
            >
              <span>
                <span className="font-medium">
                  {formatTimeRange(new Date(block.startAt), new Date(block.endAt), timezone)}
                </span>
                {block.reason && (
                  <span className="block text-muted-foreground">{block.reason}</span>
                )}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove closed time"
                disabled={remove.isPending}
                onClick={() => remove.mutate(block.id)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Close the charger</legend>
        <TextField
          label="From (date)"
          type="date"
          min={today}
          value={fromDay}
          onChange={(e) => {
            setFromDay(e.target.value);
            if (e.target.value > toDay) setToDay(e.target.value);
          }}
          error={errors.startAt}
        />
        <SelectField
          label="From (time)"
          value={fromMinute}
          onChange={(e) => setFromMinute(Number(e.target.value))}
          options={timeOptions(false)}
        />
        <TextField
          label="Until (date)"
          type="date"
          min={fromDay}
          value={toDay}
          onChange={(e) => setToDay(e.target.value)}
          error={errors.endAt}
        />
        <SelectField
          label="Until (time)"
          value={toMinute}
          onChange={(e) => setToMinute(Number(e.target.value))}
          options={timeOptions(true)}
        />
        <TextField
          label="Reason (optional, only you see it)"
          className="sm:col-span-2"
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </fieldset>
      {add.error && Object.keys(errors).length === 0 && <FormError error={add.error} />}
      <Button
        className="self-start"
        variant="outline"
        disabled={add.isPending || !fromDay || !toDay}
        onClick={submit}
      >
        Add closed time
      </Button>
    </div>
  );
}
