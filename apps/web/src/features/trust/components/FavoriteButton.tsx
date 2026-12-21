import { Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/stores/auth';
import { useFavorites, useToggleFavorite } from '../hooks';

/** Save a charger to "Saved chargers" (signed-in users only). */
export function FavoriteButton({ chargerId }: { chargerId: string }) {
  const signedIn = useAuthStore((s) => s.user !== null);
  const favorites = useFavorites();
  const toggle = useToggleFavorite();
  if (!signedIn) return null;
  const saved = favorites.data?.some((c) => c.id === chargerId) ?? false;
  // Show the intended state right away while the request runs.
  const shown = toggle.isPending ? !toggle.variables.saved : saved;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={shown}
      disabled={favorites.isPending || toggle.isPending}
      onClick={() => toggle.mutate({ chargerId, saved })}
    >
      <Heart className={shown ? 'fill-rose-500 text-rose-500' : ''} aria-hidden="true" />
      {shown ? 'Saved' : 'Save'}
    </Button>
  );
}
