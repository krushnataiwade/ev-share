import type { BookingDto } from '@ev-share/shared';
import { KeyRound, MapPin, Navigation } from 'lucide-react';
import { lazy, type ReactNode, Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { appleDirectionsUrl, googleDirectionsUrl, prefersAppleMaps } from '@/lib/directions';

// Leaflet is loaded only when a booking has a location to show.
const ExactSpotMap = lazy(() => import('./ExactSpotMap'));

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 text-muted-foreground" aria-hidden="true">
        {icon}
      </span>
      <div>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-sm">{children}</dd>
      </div>
    </div>
  );
}

/** "How to get there": the exact spot on a map, the address, and one tap to navigate. */
export function DirectionsCard({ booking }: { booking: BookingDto }) {
  const { location } = booking;
  if (!location) return null;
  const { latitude, longitude } = location;
  const google = googleDirectionsUrl(latitude, longitude);
  const apple = appleDirectionsUrl(latitude, longitude);
  const appleFirst = prefersAppleMaps();
  const isDriver = booking.viewerRole === 'DRIVER';

  const links = [
    { href: google, label: 'Google Maps' },
    { href: apple, label: 'Apple Maps' },
  ];
  if (appleFirst) links.reverse();

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>How to get there</h2>
        </CardTitle>
        {isDriver && (
          <CardDescription>
            The exact spot, shared because your booking is confirmed.
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="overflow-hidden rounded-lg border">
          <Suspense fallback={<div className="h-56 w-full animate-pulse bg-muted" />}>
            <ExactSpotMap
              latitude={latitude}
              longitude={longitude}
              label={`${booking.charger.title}, exact spot`}
            />
          </Suspense>
        </div>
        <div className="flex flex-wrap gap-2">
          {links.map((link, index) => (
            <Button key={link.label} asChild variant={index === 0 ? 'default' : 'outline'}>
              <a href={link.href} target="_blank" rel="noopener noreferrer">
                <Navigation aria-hidden="true" />
                Directions in {link.label}
              </a>
            </Button>
          ))}
        </div>
        <dl className="flex flex-col gap-3">
          <Fact icon={<MapPin className="size-4" />} label="Address">
            {location.addressLine}, {booking.charger.locality}, {booking.charger.city}{' '}
            {location.postalCode}
          </Fact>
          {location.accessInstructions && (
            <Fact icon={<KeyRound className="size-4" />} label="Access notes from the host">
              {location.accessInstructions}
            </Fact>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}
