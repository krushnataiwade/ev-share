import {
  type ChargerDto,
  type LoadGuard,
  loadGuardCloses,
  loadGuardHeadroomKw,
  loadGuardSchema,
  SLOT_MINUTES,
} from '@ev-share/shared';
import { Loader2, ShieldCheck, Zap } from 'lucide-react';
import { useState } from 'react';
import { FormError, SelectField, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSetLoadGuard } from '../hooks';
import { formatMinutes } from '../format';

const TIMES = Array.from({ length: (24 * 60) / SLOT_MINUTES }, (_, i) => ({
  value: i * SLOT_MINUTES,
  label: formatMinutes(i * SLOT_MINUTES),
}));

/** Typical Indian evening peak: cooking, geyser, AC. */
const SUGGESTED = {
  sanctionedLoadKw: '',
  homePeakKw: '',
  busyStartMinute: 18 * 60,
  busyEndMinute: 22 * 60,
};

const toText = (value: number | undefined) => (value === undefined ? '' : String(value));

/**
 * Load Guard: keeps the charger from tripping the home's main switch. If the charger plus the
 * home's peak use would pass the sanctioned load on the electricity bill, the busy hours
 * close for bookings by themselves.
 */
export function LoadGuardCard({ charger }: { charger: ChargerDto }) {
  const saved = charger.loadGuard;
  const setGuard = useSetLoadGuard();
  const [form, setForm] = useState({
    sanctionedLoadKw: toText(saved?.sanctionedLoadKw),
    homePeakKw: toText(saved?.homePeakKw),
    busyStartMinute: saved?.busyStartMinute ?? SUGGESTED.busyStartMinute,
    busyEndMinute: saved?.busyEndMinute ?? SUGGESTED.busyEndMinute,
  });
  const [problems, setProblems] = useState<Record<string, string>>({});

  const parsed = loadGuardSchema.safeParse({
    ...form,
    sanctionedLoadKw: form.sanctionedLoadKw === '' ? undefined : Number(form.sanctionedLoadKw),
    homePeakKw: form.homePeakKw === '' ? undefined : Number(form.homePeakKw),
  });
  const preview: LoadGuard | null = parsed.success ? parsed.data : null;

  const save = () => {
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setProblems(next);
      return;
    }
    setProblems({});
    setGuard.mutate({ id: charger.id, loadGuard: parsed.data });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
            Load Guard
          </h2>
        </CardTitle>
        <CardDescription>
          Stops the main switch from tripping. Tell us your sanctioned load (on your electricity
          bill) and when your home uses the most power. If the charger would push you over, those
          hours close for bookings.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <FormError error={setGuard.error} title="Could not save Load Guard" />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Sanctioned load (kW)"
            type="number"
            inputMode="decimal"
            step="0.1"
            hint="Printed on your electricity bill, e.g. 5 kW."
            value={form.sanctionedLoadKw}
            error={problems.sanctionedLoadKw}
            onChange={(e) => setForm({ ...form, sanctionedLoadKw: e.target.value })}
          />
          <TextField
            label="Home use in busy hours (kW)"
            type="number"
            inputMode="decimal"
            step="0.1"
            hint="AC, geyser, cooking together. 2–3 kW is common."
            value={form.homePeakKw}
            error={problems.homePeakKw}
            onChange={(e) => setForm({ ...form, homePeakKw: e.target.value })}
          />
          <SelectField
            label="Busy hours start"
            options={TIMES}
            value={form.busyStartMinute}
            error={problems.busyStartMinute}
            onChange={(e) => setForm({ ...form, busyStartMinute: Number(e.target.value) })}
          />
          <SelectField
            label="Busy hours end"
            options={TIMES}
            value={form.busyEndMinute}
            error={problems.busyEndMinute}
            onChange={(e) => setForm({ ...form, busyEndMinute: Number(e.target.value) })}
          />
        </div>

        {preview && (
          <p
            aria-live="polite"
            className={
              loadGuardCloses(preview, charger.powerKw)
                ? 'flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900'
                : 'flex items-start gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900'
            }
          >
            <Zap className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Charger {charger.powerKw} kW + home {preview.homePeakKw} kW ={' '}
              {Math.round((charger.powerKw + preview.homePeakKw) * 10) / 10} kW of your{' '}
              {preview.sanctionedLoadKw} kW.{' '}
              {loadGuardCloses(preview, charger.powerKw)
                ? `Too much: ${formatMinutes(preview.busyStartMinute)} – ${formatMinutes(preview.busyEndMinute || 1440)} will be closed for bookings.`
                : `Fine: ${loadGuardHeadroomKw(preview, charger.powerKw)} kW to spare, so nothing closes.`}
            </span>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save} disabled={setGuard.isPending}>
            {setGuard.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
            {saved ? 'Save changes' : 'Turn on Load Guard'}
          </Button>
          {saved && (
            <Button
              variant="outline"
              disabled={setGuard.isPending}
              onClick={() =>
                setGuard.mutate(
                  { id: charger.id, loadGuard: null },
                  {
                    onSuccess: () =>
                      setForm({ ...SUGGESTED, sanctionedLoadKw: '', homePeakKw: '' }),
                  },
                )
              }
            >
              Turn off
            </Button>
          )}
          {saved && (
            <span className="text-sm text-muted-foreground">
              {saved.closes ? 'On: busy hours are closed.' : 'On: no hours closed right now.'}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
