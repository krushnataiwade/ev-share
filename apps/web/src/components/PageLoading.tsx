import { CableLoader } from './ev';

/** Centred charging-cable loader with a screen-reader message, for whole-page waits. */
export function PageLoading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex justify-center py-24 text-muted-foreground">
      <CableLoader />
      <span className="sr-only">{label}</span>
    </div>
  );
}
