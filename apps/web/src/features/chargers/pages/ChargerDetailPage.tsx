import { AMENITY_LABELS, type ChargerDto, CONNECTORS, WEEKDAYS } from '@ev-share/shared';
import { BadgeCheck, Lock, MapPin, Navigation, PlugZap, ShieldAlert, Zap } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, useParams } from 'react-router';
import { FormError } from '@/components/form';
import { PageLoading } from '@/components/PageLoading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BookingForm } from '@/features/bookings/components/BookingForm';
import { assetUrl } from '@/lib/api';
import { googleDirectionsUrl } from '@/lib/directions';
import { ChargerReviews } from '@/features/trust/components/ChargerReviews';
import { FavoriteButton } from '@/features/trust/components/FavoriteButton';
import { ReportProblem } from '@/features/trust/components/ReportProblem';
import { TrustPanel } from '@/features/trust/components/TrustPanel';
import { useAuthStore } from '@/stores/auth';
import { ApproximateAreaMap } from '../components/ApproximateAreaMap';
import { ChargingCalculator } from '../components/ChargingCalculator';
import { formatDuration, formatPrice, formatWindow } from '../format';
import { useCharger } from '../hooks';

/** Monday first, as Indian calendars show the week. */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function Gallery({ charger }: { charger: ChargerDto }) {
  const [index, setIndex] = useState(0);
  const images = charger.images;
  const shown = images[index] ?? images[0];
  if (!shown) {
    return (
      <div className="grid aspect-[16/9] place-items-center rounded-xl border bg-primary/5 text-primary">
        <PlugZap className="size-12" aria-hidden="true" />
        <span className="sr-only">No photos yet</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <img
        src={assetUrl(shown.url)}
        alt={`Photo ${index + 1} of ${images.length}: ${charger.title}`}
        className="aspect-[16/9] w-full rounded-xl border object-cover"
      />
      {images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Photos">
          {images.map((image, i) => (
            <li key={image.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show photo ${i + 1}`}
                aria-current={i === index ? 'true' : undefined}
                className="block overflow-hidden rounded-md border-2 border-transparent aria-[current=true]:border-primary"
              >
                <img src={assetUrl(image.url)} alt="" className="h-14 w-20 object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function WeeklyHours({ charger }: { charger: ChargerDto }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      {DAY_ORDER.map((day) => {
        const windows = charger.availabilityRules.filter((rule) => rule.dayOfWeek === day);
        return (
          <div key={day} className="contents">
            <dt className="font-medium">{WEEKDAYS[day]}</dt>
            <dd className="text-muted-foreground">
              {windows.length === 0
                ? 'Unavailable'
                : windows.map((rule) => formatWindow(rule.startMinute, rule.endMinute)).join(', ')}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function BookingCard({ charger }: { charger: ChargerDto }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-2xl font-semibold">
            {formatPrice(charger.priceAmount, charger.pricingModel)}
          </p>
          <p className="text-sm text-muted-foreground">
            Bookings of {formatDuration(charger.minBookingMinutes)} to{' '}
            {formatDuration(charger.maxBookingMinutes)} ·{' '}
            {charger.bookingMode === 'INSTANT'
              ? 'confirmed instantly'
              : 'the host approves each request'}
          </p>
        </div>
        <BookingForm charger={charger} />
      </CardContent>
    </Card>
  );
}

/** The public listing page. Exact address and access notes appear only for the host here. */
export function ChargerDetailPage() {
  const { id = '' } = useParams();
  const charger = useCharger(id);
  const userId = useAuthStore((s) => s.user?.id);

  if (charger.isPending) return <PageLoading label="Loading charger…" />;
  if (charger.isError) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-10 sm:px-6">
        <FormError error={charger.error} title="Could not load this charger" />
        <Link
          to="/find"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          ← Find a charger
        </Link>
      </div>
    );
  }
  const data = charger.data;
  const isOwner = userId === data.host.id;
  const p = data.privateDetails;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Link
        to="/find"
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        ← Find a charger
      </Link>

      {isOwner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <span>
            {data.status === 'ACTIVE'
              ? 'This is how drivers see your listing (plus the private details only you can see).'
              : 'This listing is not published: only you can see this page.'}
          </span>
          <Button asChild size="sm" variant="outline">
            <Link to={`/host/chargers/${data.id}`}>Manage listing</Link>
          </Button>
        </div>
      )}

      {/* One booking card: after the title on phones, a sticky sidebar on wide screens. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Gallery charger={data} />

          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              {data.title}
            </h1>
            <p className="flex items-center gap-1 text-muted-foreground">
              <MapPin className="size-4" aria-hidden="true" />
              {data.locality}, {data.city}, {data.state}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Badge variant="secondary">
                <Zap aria-hidden="true" />
                {data.chargerType} {data.powerKw} kW
              </Badge>
              {data.connectorTypes.map((type) => (
                <Badge key={type} variant="outline">
                  {CONNECTORS[type].label}
                </Badge>
              ))}
              {data.isDemo && <Badge variant="outline">Demo listing</Badge>}
            </div>
            {!isOwner && (
              <div className="pt-1">
                <FavoriteButton chargerId={data.id} />
              </div>
            )}
          </div>
        </div>

        <aside
          aria-label="Book this charger"
          className="min-w-0 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"
        >
          <BookingCard charger={data} />
        </aside>

        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1">
          <Section title="About this charger">
            <p className="text-sm whitespace-pre-line">{data.description}</p>
            <p className="mt-4 flex items-center gap-2 text-sm">
              <span>
                Hosted by <span className="font-medium">{data.host.displayName}</span>
              </span>
              {data.host.verificationStatus === 'VERIFIED' ? (
                <Badge variant="secondary">
                  <BadgeCheck aria-hidden="true" />
                  Verified host
                </Badge>
              ) : (
                <Badge variant="outline">Not verified yet</Badge>
              )}
            </p>
          </Section>

          <Section
            title="Estimate your charge"
            description="Time and cost for your car at this charger, before you book."
          >
            <ChargingCalculator charger={data} />
          </Section>

          <Section
            title="Weekly hours"
            description="When the host makes the charger available. Bookings fill these hours."
          >
            <WeeklyHours charger={data} />
          </Section>

          {(data.amenities.length > 0 || data.safetyInstructions) && (
            <Section title="Amenities and safety">
              {data.amenities.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {data.amenities.map((amenity) => (
                    <li key={amenity}>
                      <Badge variant="outline">{AMENITY_LABELS[amenity]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
              {data.safetyInstructions && (
                <p className="mt-4 flex items-start gap-2 text-sm">
                  <ShieldAlert
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {data.safetyInstructions}
                </p>
              )}
            </Section>
          )}

          <Section
            title="Location"
            description="The charger is somewhere inside the circle. The exact address and access notes are shared once your booking is confirmed."
          >
            <div className="overflow-hidden rounded-lg border">
              <ApproximateAreaMap latitude={data.approxLatitude} longitude={data.approxLongitude} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <Button asChild variant="outline" size="sm">
                <a
                  href={googleDirectionsUrl(data.approxLatitude, data.approxLongitude)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation aria-hidden="true" />
                  Directions to the area
                </a>
              </Button>
              <span className="text-muted-foreground">
                Turn-by-turn to the exact gate appears in your booking once it is confirmed.
              </span>
            </div>
            {p && (
              <p className="mt-3 flex items-start gap-2 text-sm">
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>
                  <span className="font-medium">Only you can see this:</span> {p.addressLine},{' '}
                  {p.postalCode}
                  {p.accessInstructions && ` · ${p.accessInstructions}`}
                </span>
              </p>
            )}
          </Section>

          {data.status === 'ACTIVE' && (
            <Section
              title="Reliability and availability"
              description="Worked out from bookings, reviews and reports, with every step shown."
            >
              <TrustPanel chargerId={data.id} />
            </Section>
          )}

          <Section title="Reviews" description="From riders who completed a booking here.">
            <ChargerReviews chargerId={data.id} />
          </Section>

          {!isOwner && <ReportProblem chargerId={data.id} />}
        </div>
      </div>
    </div>
  );
}
