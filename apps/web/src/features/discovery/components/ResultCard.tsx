import { type ChargerSummaryDto, CONNECTORS, formatPaise } from '@ev-share/shared';
import { BadgeCheck, MapPin, PlugZap, Star, Zap } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { formatPrice } from '@/features/chargers/format';
import { assetUrl } from '@/lib/api';
import { cn } from 'cn';

interface ResultCardProps {
  charger: ChargerSummaryDto;
  highlighted?: boolean;
  onHover?: (id: string | null) => void;
}

export function ResultCard({ charger, highlighted = false, onHover = () => {} }: ResultCardProps) {
  return (
    <li onMouseEnter={() => onHover(charger.id)} onMouseLeave={() => onHover(null)}>
      <Link
        to={`/chargers/${charger.id}`}
        onFocus={() => onHover(charger.id)}
        onBlur={() => onHover(null)}
        className={cn(
          'flex gap-4 rounded-lg border bg-card p-3 transition-colors hover:bg-accent/50',
          highlighted && 'border-primary ring-1 ring-primary',
        )}
      >
        {charger.coverImageUrl ? (
          <img
            src={assetUrl(charger.coverImageUrl)}
            alt=""
            loading="lazy"
            className="size-20 shrink-0 rounded-md border object-cover sm:size-24"
          />
        ) : (
          <span className="grid size-20 shrink-0 place-items-center rounded-md bg-primary/10 text-primary sm:size-24">
            <PlugZap className="size-7" aria-hidden="true" />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-start justify-between gap-2">
            <span className="line-clamp-2 font-medium">{charger.title}</span>
            {charger.distanceKm !== null && (
              <span className="shrink-0 text-sm font-medium text-muted-foreground">
                {charger.distanceKm.toFixed(1)} km
              </span>
            )}
          </span>
          {charger.rating && (
            <span className="flex items-center gap-1 text-sm">
              <Star
                className="size-3.5 shrink-0 fill-amber-400 text-amber-400"
                aria-hidden="true"
              />
              <span className="font-medium">{charger.rating.average.toFixed(1)}</span>
              <span className="text-muted-foreground">
                ({charger.rating.count} {charger.rating.count === 1 ? 'review' : 'reviews'})
              </span>
            </span>
          )}
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {charger.locality}, {charger.city}
            </span>
          </span>
          <span className="flex items-center gap-1 text-sm">
            <Zap className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            {charger.chargerType} {charger.powerKw} kW ·{' '}
            {charger.connectorTypes.map((type) => CONNECTORS[type].label).join(', ')}
          </span>
          <span className="text-sm">
            <span className="font-medium">
              {formatPrice(charger.priceAmount, charger.pricingModel)}
            </span>
            {charger.pricingModel === 'PER_KWH' && charger.priceAmount > 0 && (
              <span className="text-muted-foreground">
                {' '}
                · about {formatPaise(charger.estimatedHourlyCostPaise)} per hour of charging
              </span>
            )}
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            {charger.bookingMode === 'INSTANT' && (
              <Badge variant="secondary">Instant booking</Badge>
            )}
            {charger.host.verificationStatus === 'VERIFIED' && (
              <Badge variant="outline">
                <BadgeCheck aria-hidden="true" />
                Verified host
              </Badge>
            )}
            {charger.isDemo && <Badge variant="outline">Demo listing</Badge>}
          </span>
        </span>
      </Link>
    </li>
  );
}
