import { Clock, ListOrdered, Search, ShieldCheck } from 'lucide-react';
import type { ComponentType } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** The five availability-confidence levels exactly as specified in PROJECT_CONTEXT §12. */
const CONFIDENCE_LEVELS = [
  { label: 'Issue reported recently', dot: 'bg-destructive' },
  { label: 'Host confirmed availability (last 24 h)', dot: 'bg-success' },
  { label: 'Used successfully in the last 7 days', dot: 'bg-success/70' },
  { label: 'Scheduled availability (not recently confirmed)', dot: 'bg-warning' },
  { label: 'Availability not confirmed in 30+ days', dot: 'bg-muted-foreground/50' },
] as const;

const PILLARS: { icon: ComponentType<{ className?: string }>; title: string; body: string }[] = [
  {
    icon: Clock,
    title: 'Honest availability',
    body: 'We never claim a private charger is “live”. You see when it was last confirmed by the host or used successfully, so you can judge before you drive.',
  },
  {
    icon: ShieldCheck,
    title: 'Reliability that respects thin data',
    body: 'Scores count only what the host is responsible for, shrink toward a neutral value when there are few bookings, and show “not enough data yet” instead of a misleading number.',
  },
  {
    icon: ListOrdered,
    title: 'Explainable charger matching',
    body: 'Recommendations come from transparent, weighted rules: distance, estimated cost, usable power, reliability and availability. Every rank comes with the reasons behind it.',
  },
];

const HONESTY = [
  'EV Share does not connect to chargers. It cannot see whether a charger is free right now.',
  'Charging sessions in the app are simulated and always labelled “Simulation”.',
  'No payments are taken yet. All amounts are estimates.',
  'Demo listings and accounts are clearly marked as demo data.',
];

export function LandingPage() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:py-24">
        <div className="flex flex-col gap-6">
          <Badge variant="secondary" className="w-fit">
            Private EV charger sharing · India
          </Badge>
          <h1 className="text-4xl leading-[1.08] font-semibold text-balance sm:text-6xl">
            Charge at a neighbour&apos;s. <span className="text-primary">Skip the queue.</span>
          </h1>
          <p className="max-w-xl text-lg text-pretty text-muted-foreground">
            EV Share connects EV drivers with private chargers at homes, housing societies and small
            businesses, and tells you plainly how much each listing can be trusted.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/find">
                <Search aria-hidden="true" />
                Find a charger
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/host">Share your charger</Link>
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>How we describe availability</CardTitle>
            <CardDescription>
              Every listing shows one of these levels. None of them means &ldquo;live&rdquo;.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {CONFIDENCE_LEVELS.map((level) => (
                <li key={level.label} className="flex items-center gap-3 text-sm">
                  <span
                    aria-hidden="true"
                    className={`size-2.5 shrink-0 rounded-full ${level.dot}`}
                  />
                  {level.label}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="pillars-heading" className="border-y bg-card">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="pillars-heading" className="text-2xl font-semibold tracking-tight">
            Built around trust, not just bookings
          </h2>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex flex-col gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-accent text-primary">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="font-semibold">{title}</h3>
                <p className="text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="honesty-heading" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 id="honesty-heading" className="text-2xl font-semibold tracking-tight">
          What EV Share does not pretend
        </h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {HONESTY.map((line) => (
            <li key={line} className="rounded-xl border bg-card p-4 text-sm">
              {line}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
