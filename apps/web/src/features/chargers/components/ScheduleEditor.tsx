import {
  type AvailabilityRule,
  availabilityRulesSchema,
  SLOT_MINUTES,
  WEEKDAYS,
} from '@ev-share/shared';
import { CheckCircle2, Copy, Loader2, Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FormError } from '@/components/form';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formatMinutes } from '../format';

/** Monday first, as Indian calendars show the week. Day numbers stay 0 = Sunday. */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_MINUTES = 24 * 60;

const START_OPTIONS = Array.from(
  { length: DAY_MINUTES / SLOT_MINUTES },
  (_, i) => i * SLOT_MINUTES,
);
const END_OPTIONS = START_OPTIONS.map((minutes) => minutes + SLOT_MINUTES);

const EVENING = { startMinute: 18 * 60, endMinute: 22 * 60 };

const sortRules = (rules: AvailabilityRule[]) =>
  [...rules].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute);

const sameRules = (a: AvailabilityRule[], b: AvailabilityRule[]) =>
  JSON.stringify(sortRules(a)) === JSON.stringify(sortRules(b));

/** A sensible next window for a day: right after its last one, else the evening. */
function nextWindow(dayRules: AvailabilityRule[]) {
  const lastEnd = Math.max(0, ...dayRules.map((rule) => rule.endMinute));
  if (dayRules.length === 0) return EVENING;
  if (lastEnd >= DAY_MINUTES) return null;
  return { startMinute: lastEnd, endMinute: Math.min(DAY_MINUTES, lastEnd + 2 * 60) };
}

interface ScheduleEditorProps {
  initialRules: AvailabilityRule[];
  timezone: string;
  pending: boolean;
  error: unknown;
  onSave: (rules: AvailabilityRule[], onSaved: () => void) => void;
}

export function ScheduleEditor({
  initialRules,
  timezone,
  pending,
  error,
  onSave,
}: ScheduleEditorProps) {
  const [rules, setRules] = useState<AvailabilityRule[]>(() => sortRules(initialRules));
  const [saved, setSaved] = useState<AvailabilityRule[]>(initialRules);
  const dirty = !sameRules(rules, saved);

  const validation = useMemo(() => availabilityRulesSchema.safeParse({ rules }), [rules]);
  /** Problems per rule index, from the same schema the server uses. */
  const problems = useMemo(() => {
    const byIndex = new Map<number, string>();
    if (validation.success) return byIndex;
    for (const issue of validation.error.issues) {
      const index = issue.path[1];
      if (typeof index === 'number' && !byIndex.has(index)) byIndex.set(index, issue.message);
    }
    return byIndex;
  }, [validation]);

  const update = (index: number, patch: Partial<AvailabilityRule>) =>
    setRules((current) => current.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)));
  const remove = (index: number) => setRules((current) => current.filter((_, i) => i !== index));
  const add = (dayOfWeek: number) =>
    setRules((current) => {
      const window = nextWindow(current.filter((rule) => rule.dayOfWeek === dayOfWeek));
      return window ? sortRules([...current, { dayOfWeek, ...window }]) : current;
    });
  const copyMondayToWeekdays = () =>
    setRules((current) => {
      const monday = current.filter((rule) => rule.dayOfWeek === 1);
      const others = current.filter(
        (rule) => rule.dayOfWeek === 0 || rule.dayOfWeek === 6 || rule.dayOfWeek === 1,
      );
      const copies = [2, 3, 4, 5].flatMap((dayOfWeek) =>
        monday.map((rule) => ({ ...rule, dayOfWeek })),
      );
      return sortRules([...others, ...copies]);
    });
  const preset = (name: 'weekday-evenings' | 'all-day' | 'clear') =>
    setRules(
      name === 'clear'
        ? []
        : name === 'all-day'
          ? [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
              dayOfWeek,
              startMinute: 0,
              endMinute: DAY_MINUTES,
            }))
          : [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, ...EVENING })),
    );

  const save = () => {
    if (!validation.success) return;
    const toSave = sortRules(rules);
    onSave(toSave, () => setSaved(toSave));
  };

  const hasMonday = rules.some((rule) => rule.dayOfWeek === 1);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => preset('weekday-evenings')}
        >
          Weekday evenings
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => preset('all-day')}>
          Every day, all day
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={copyMondayToWeekdays}
          disabled={!hasMonday}
        >
          <Copy aria-hidden="true" />
          Copy Monday to Tue–Fri
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => preset('clear')}>
          Clear all
        </Button>
      </div>

      <ul className="flex flex-col divide-y rounded-lg border">
        {DAY_ORDER.map((dayOfWeek) => {
          const day = WEEKDAYS[dayOfWeek] ?? '';
          const entries = rules
            .map((rule, index) => ({ rule, index }))
            .filter(({ rule }) => rule.dayOfWeek === dayOfWeek);
          return (
            <li key={dayOfWeek} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
              <span className="w-28 shrink-0 pt-1.5 text-sm font-medium">{day}</span>
              <div className="flex flex-1 flex-col gap-2">
                {entries.length === 0 && (
                  <span className="pt-1.5 text-sm text-muted-foreground">Unavailable</span>
                )}
                {entries.map(({ rule, index }, position) => {
                  const label = `${day} window ${position + 1}`;
                  const problem = problems.get(index);
                  return (
                    <div key={index} className="flex flex-col gap-1">
                      <div className="flex items-center gap-1.5 sm:gap-2">
                        <NativeSelect
                          size="sm"
                          aria-label={`${label} starts`}
                          aria-invalid={problem ? true : undefined}
                          value={rule.startMinute}
                          onChange={(event) =>
                            update(index, { startMinute: Number(event.target.value) })
                          }
                          wrapperClassName="min-w-0 flex-1 sm:flex-none"
                          className="pr-8 pl-2.5 sm:w-32 sm:pr-9 sm:pl-3"
                        >
                          {START_OPTIONS.map((minutes) => (
                            <NativeSelectOption key={minutes} value={minutes}>
                              {formatMinutes(minutes)}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                        <span className="text-sm text-muted-foreground">to</span>
                        <NativeSelect
                          size="sm"
                          aria-label={`${label} ends`}
                          aria-invalid={problem ? true : undefined}
                          value={rule.endMinute}
                          onChange={(event) =>
                            update(index, { endMinute: Number(event.target.value) })
                          }
                          wrapperClassName="min-w-0 flex-1 sm:flex-none"
                          className="pr-8 pl-2.5 sm:w-32 sm:pr-9 sm:pl-3"
                        >
                          {END_OPTIONS.map((minutes) => (
                            <NativeSelectOption key={minutes} value={minutes}>
                              {formatMinutes(minutes)}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${label}`}
                          onClick={() => remove(index)}
                        >
                          <X aria-hidden="true" />
                        </Button>
                      </div>
                      {problem && <p className="text-xs font-medium text-destructive">{problem}</p>}
                    </div>
                  );
                })}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Add time on ${day}`}
                onClick={() => add(dayOfWeek)}
                disabled={nextWindow(entries.map(({ rule }) => rule)) === null}
                className="self-start"
              >
                <Plus aria-hidden="true" />
                Add time
              </Button>
            </li>
          );
        })}
      </ul>

      <p className="text-xs text-muted-foreground">
        Times are local to the charger ({timezone === 'Asia/Kolkata' ? 'India time' : timezone}).
        For overnight availability, add “10:00 PM to midnight” on one day and “12:00 AM to 6:00 AM”
        on the next.
      </p>

      <FormError error={error} title="Could not save the schedule" />

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={save} disabled={pending || !dirty || !validation.success}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          Save schedule
        </Button>
        {!dirty && saved.length > 0 && !pending && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
            Schedule saved
          </p>
        )}
        {dirty && <p className="text-sm text-muted-foreground">Unsaved changes</p>}
      </div>
    </div>
  );
}
