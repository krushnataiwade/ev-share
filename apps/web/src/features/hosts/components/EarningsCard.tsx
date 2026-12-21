import { formatPaise } from '@ev-share/shared';
import { IndianRupee } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from 'cn';
import { useHostEarnings } from '../hooks';

function Stat({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-0.5 rounded-lg p-3',
        highlight ? 'bg-accent text-accent-foreground' : 'bg-muted/60',
      )}
    >
      <dt className={cn('text-xs', !highlight && 'text-muted-foreground')}>{label}</dt>
      <dd className="font-display text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** The host's simulated earnings: the total, the last six months and each charger. */
export function EarningsCard() {
  const { data, isPending, isError } = useHostEarnings();
  if (isPending || isError) return null;
  const best = Math.max(1, ...data.months.map((month) => month.netPaise));
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2">
            <IndianRupee className="size-5 text-primary" aria-hidden="true" />
            Earnings
          </h2>
        </CardTitle>
        <CardDescription>
          Simulated from completed bookings: no money is collected or paid out yet.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <div className="flex flex-col">
            <span className="text-sm text-muted-foreground">You earn</span>
            <span className="font-display text-4xl font-semibold tabular-nums">
              {formatPaise(data.netPaise)}
            </span>
            <span className="text-xs text-muted-foreground">
              {`after ${formatPaise(data.commissionPaise)} commission`}
            </span>
          </div>
          <dl className="grid min-w-60 flex-1 grid-cols-3 gap-2">
            <Stat label="Completed" value={data.completedBookings} />
            <Stat label="Coming up" value={data.upcomingBookings} />
            <Stat
              label="To answer"
              value={data.pendingRequests}
              highlight={data.pendingRequests > 0}
            />
          </dl>
        </div>

        <table className="w-full text-sm">
          <caption className="pb-2 text-left text-xs text-muted-foreground">
            Last six months
          </caption>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1.5 font-medium">
                Month
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                Bookings
              </th>
              <th scope="col" className="py-1.5 pl-4 text-right font-medium">
                You earned
              </th>
            </tr>
          </thead>
          <tbody>
            {data.months.map((month) => (
              <tr key={month.month} className="border-b last:border-0">
                <th scope="row" className="py-2 text-left font-normal whitespace-nowrap">
                  {month.label}
                </th>
                <td className="py-2 text-right tabular-nums">{month.bookings}</td>
                <td className="py-2 pl-4">
                  <span className="flex items-center justify-end gap-3">
                    <span
                      aria-hidden="true"
                      className="hidden h-2 max-w-40 flex-1 overflow-hidden rounded-full bg-muted sm:block"
                    >
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${(month.netPaise / best) * 100}%` }}
                      />
                    </span>
                    <span className="w-16 text-right tabular-nums">
                      {formatPaise(month.netPaise)}
                    </span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {data.chargers.length > 1 && (
          <ul className="flex flex-col gap-1.5 text-sm">
            {data.chargers.map((charger) => (
              <li key={charger.id} className="flex justify-between gap-3">
                <span className="truncate">{charger.title}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {charger.completed} completed · {formatPaise(charger.netPaise)}
                  {charger.rating && ` · ${charger.rating.average.toFixed(1)}★`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
