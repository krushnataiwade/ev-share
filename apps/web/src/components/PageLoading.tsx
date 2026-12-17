import { Loader2 } from 'lucide-react';

/** Centred spinner with a screen-reader message, for whole-page waits. */
export function PageLoading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex justify-center py-24 text-muted-foreground">
      <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
