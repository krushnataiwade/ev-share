import { CalendarCheck, ShieldCheck } from 'lucide-react';
import { reliabilityText } from '../format';
import { useChargerScores } from '../hooks';
import { ScoreBreakdown } from './ScoreBreakdown';

/** Reliability and availability confidence on a charger's page, with the working shown. */
export function TrustPanel({ chargerId }: { chargerId: string }) {
  const { data, isError, isPending } = useChargerScores(chargerId);
  if (isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (isError) return <p className="text-sm text-muted-foreground">Scores could not be loaded.</p>;
  const { reliability, availability } = data;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-2 rounded-lg border p-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="flex flex-col">
            <span className="text-xs text-muted-foreground">Reliability</span>
            <span className="font-medium">{reliabilityText(data)}</span>
            <span className="text-xs text-muted-foreground">
              {reliability.completed} completed booking{reliability.completed === 1 ? '' : 's'}
            </span>
          </span>
        </div>
        <div className="flex items-start gap-2 rounded-lg border p-3">
          <CalendarCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="flex flex-col">
            <span className="text-xs text-muted-foreground">Availability</span>
            <span className="font-medium">{availability.label}</span>
          </span>
        </div>
      </div>
      <details className="rounded-lg border px-3 py-2">
        <summary className="cursor-pointer font-medium text-primary">
          How is this calculated?
        </summary>
        <div className="flex flex-col gap-3 pt-3">
          <ScoreBreakdown factors={reliability.factors} total={reliability.score} />
          <p className="text-xs text-muted-foreground">
            Fixed rules, not AI. Only things the host controls count: a rider’s no-show or
            cancellation never lowers the score. A number is shown from 3 bookings, a band
            (Excellent 85+, Good 70+, Fair 50+) from 10. Availability comes from the host confirming
            the schedule, recent completed bookings and open problem reports.
          </p>
        </div>
      </details>
      <p className="text-xs text-muted-foreground">
        EV Share does not connect to this charger. Availability is based on the host’s schedule and
        recent platform activity.
      </p>
    </div>
  );
}
