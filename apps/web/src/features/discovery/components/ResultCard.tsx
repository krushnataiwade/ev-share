import { type ChargerSummaryDto, CONNECTORS, formatPaise } from '@ev-share/shared';
import { BadgeCheck, CalendarCheck, MapPin, PlugZap, ShieldCheck, Star, Zap } from 'lucide-react';
import { Link } from 'react-router';
import { Ring } from '@/components/Ring';
import { Badge } from '@/components/ui/badge';
import { formatPrice } from '@/features/chargers/format';
import { ScoreBreakdown } from '@/features/trust/components/ScoreBreakdown';
import { reliabilityText } from '@/features/trust/format';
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
          'flex gap-4 rounded-xl border bg-card p-3 shadow-xs transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-md',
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
          <span className="grid size-20 shrink-0 place-items-center rounded-lg bg-accent text-primary sm:size-24">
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
          <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              Reliability: {reliabilityText(charger)}
            </span>
            <span className="flex items-center gap-1">
              <CalendarCheck className="size-3.5 shrink-0" aria-hidden="true" />
              {charger.availability.label}
            </span>
          </span>
        </span>
      </Link>
      {charger.match && (
        <div className="mt-1.5 flex gap-3 rounded-xl border bg-card px-3 py-2.5 text-xs">
          <Ring value={charger.match.score} size={40} thickness={4}>
            <span aria-hidden="true" className="font-display text-sm font-semibold">
              {charger.match.score}
            </span>
          </Ring>
          <div className="min-w-0 flex-1">
            <p>
              <span className="sr-only">Match {charger.match.score}</span>{' '}
              {charger.match.explanation}
            </p>
            {charger.match.caveats.map((caveat) => (
              <p key={caveat} className="text-muted-foreground">
                {caveat}
              </p>
            ))}
            <details className="pt-1">
              <summary className="cursor-pointer font-medium text-primary">
                How is this calculated?
              </summary>
              <div className="pt-2">
                <ScoreBreakdown factors={charger.match.factors} total={charger.match.score} />
                <p className="pt-2 text-muted-foreground">
                  Ranked by fixed, transparent rules (not AI). Change what it favours with “Best
                  match favours”.
                </p>
              </div>
            </details>
          </div>
        </div>
      )}
    </li>
  );
}
