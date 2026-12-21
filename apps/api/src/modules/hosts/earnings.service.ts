import type { EarningsMonthDto, HostEarningsDto } from '@ev-share/shared';
import { prisma } from '../../lib/prisma';
import { ratingSummaries } from '../trust/reviews.service';

const MONTHS = 6;
const IST = 'Asia/Kolkata';
const monthKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit' })
    .format(date)
    .slice(0, 7);
const monthLabel = (date: Date) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: IST, month: 'short', year: 'numeric' }).format(date);

/**
 * A host's simulated earnings: completed bookings at the charging session's final amount (or the
 * booked price when there was no session), less the commission fixed when each was booked.
 */
export async function hostEarnings(hostId: string, now: Date): Promise<HostEarningsDto> {
  const chargers = await prisma.charger.findMany({
    where: { hostId },
    select: { id: true, title: true, status: true },
    orderBy: { createdAt: 'asc' },
  });
  const ids = chargers.map((c) => c.id);
  const [completed, upcomingBookings, pendingRequests, ratings] = await Promise.all([
    prisma.booking.findMany({
      where: { chargerId: { in: ids }, status: 'COMPLETED' },
      select: {
        chargerId: true,
        estimatedAmount: true,
        commissionPctSnapshot: true,
        completedAt: true,
        endAt: true,
        session: { select: { finalAmount: true, finalEnergyFromGridKwh: true } },
      },
    }),
    prisma.booking.count({
      where: { chargerId: { in: ids }, status: 'CONFIRMED', endAt: { gt: now } },
    }),
    prisma.booking.count({ where: { chargerId: { in: ids }, status: 'PENDING' } }),
    ratingSummaries(ids),
  ]);

  // The last six months, oldest first, so empty months still show.
  const months: EarningsMonthDto[] = [];
  for (let back = MONTHS - 1; back >= 0; back -= 1) {
    const day = new Date(now);
    day.setUTCDate(15);
    day.setUTCMonth(day.getUTCMonth() - back);
    months.push({ month: monthKey(day), label: monthLabel(day), bookings: 0, netPaise: 0 });
  }
  const byMonth = new Map(months.map((m) => [m.month, m]));
  const perCharger = new Map(ids.map((id) => [id, { completed: 0, netPaise: 0 }]));

  let grossPaise = 0;
  let commissionPaise = 0;
  let energyKwh = 0;
  for (const booking of completed) {
    const gross = booking.session?.finalAmount ?? booking.estimatedAmount;
    const commission = Math.round((gross * booking.commissionPctSnapshot.toNumber()) / 100);
    grossPaise += gross;
    commissionPaise += commission;
    energyKwh += booking.session?.finalEnergyFromGridKwh?.toNumber() ?? 0;
    const month = byMonth.get(monthKey(booking.completedAt ?? booking.endAt));
    if (month) {
      month.bookings += 1;
      month.netPaise += gross - commission;
    }
    const entry = perCharger.get(booking.chargerId);
    if (entry) {
      entry.completed += 1;
      entry.netPaise += gross - commission;
    }
  }

  return {
    completedBookings: completed.length,
    upcomingBookings,
    pendingRequests,
    grossPaise,
    commissionPaise,
    netPaise: grossPaise - commissionPaise,
    energyKwh: Math.round(energyKwh * 10) / 10,
    months,
    chargers: chargers.map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      ...perCharger.get(c.id)!,
      rating: ratings.get(c.id) ?? null,
    })),
  };
}
