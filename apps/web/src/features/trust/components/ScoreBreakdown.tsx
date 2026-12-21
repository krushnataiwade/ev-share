import type { ScoreFactor } from '@ev-share/shared';

/** Each part of a score: what it measured, its share, and the points it adds. */
export function ScoreBreakdown({
  factors,
  total,
}: {
  factors: ScoreFactor<string>[];
  total: number | null;
}) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ul className="flex flex-col gap-2.5">
        {factors.map((factor) => (
          <li key={factor.key} className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{factor.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {Math.round(factor.value * 100)}% × {Math.round(factor.weight * 100)}% ={' '}
                <span className="font-medium text-foreground">{factor.points.toFixed(1)}</span>
              </span>
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${Math.round(factor.value * 100)}%` }}
              />
            </span>
            <span className="text-xs text-muted-foreground">{factor.detail}</span>
          </li>
        ))}
      </ul>
      {total !== null && (
        <p className="border-t pt-2 text-xs text-muted-foreground">
          Total: <span className="font-medium text-foreground">{total}</span> out of 100 (each
          part’s value × its weight, added up).
        </p>
      )}
    </div>
  );
}
