import { cn } from 'cn';
import { useHealth } from '../hooks';

type Tone = 'pending' | 'ok' | 'warning' | 'error';

const DOT: Record<Tone, string> = {
  pending: 'bg-muted-foreground/40 animate-pulse',
  ok: 'bg-success',
  warning: 'bg-warning',
  error: 'bg-destructive',
};

/**
 * Small, honest system-status line: says exactly what was checked (API and database),
 * never "online"/"live" for chargers.
 */
export function ApiStatus({ className }: { className?: string }) {
  const { data, isPending, isError } = useHealth();

  let tone: Tone;
  let label: string;
  if (isPending) {
    tone = 'pending';
    label = 'Checking system status…';
  } else if (isError) {
    tone = 'error';
    label = 'API unreachable';
  } else if (data.db === 'up') {
    tone = 'ok';
    label = `API online · database connected · v${data.version}`;
  } else {
    tone = 'warning';
    label = 'API online · database unreachable';
  }

  return (
    <p
      role="status"
      aria-live="polite"
      className={cn('inline-flex items-center gap-2 text-sm text-muted-foreground', className)}
    >
      <span aria-hidden="true" className={cn('size-2 rounded-full', DOT[tone])} />
      {label}
    </p>
  );
}
