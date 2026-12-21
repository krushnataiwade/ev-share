import { formatPaise } from '@ev-share/shared';
import { IndianRupee } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useHostEarnings } from '../hooks';

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** The host's simulated earnings: totals, the last six months and each charger. */
export function EarningsCard() {
  const { data, isPending, isError } = useHostEarnings();
  if (isPending || isError) return null;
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
      <CardContent className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat
            label="You earn"
            value={formatPaise(data.netPaise)}
            hint={`after ${formatPaise(data.commissionPaise)} commission`}
          />
          <Stat label="Completed" value={String(data.completedBookings)} hint="bookings" />
          <Stat label="Coming up" value={String(data.upcomingBookings)} hint="confirmed" />
          <Stat label="To answer" value={String(data.pendingRequests)} hint="requests" />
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
              <th scope="col" className="py-1.5 text-right font-medium">
                You earned
              </th>
            </tr>
          </thead>
          <tbody>
            {data.months.map((month) => (
              <tr key={month.month} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-normal">
                  {month.label}
                </th>
                <td className="py-1.5 text-right tabular-nums">{month.bookings}</td>
                <td className="py-1.5 text-right tabular-nums">{formatPaise(month.netPaise)}</td>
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
