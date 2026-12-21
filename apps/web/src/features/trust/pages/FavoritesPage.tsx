import { Heart } from 'lucide-react';
import { Link } from 'react-router';
import { FormError } from '@/components/form';
import { PageLoading } from '@/components/PageLoading';
import { Button } from '@/components/ui/button';
import { ResultCard } from '@/features/discovery/components/ResultCard';
import { useFavorites } from '../hooks';

export function FavoritesPage() {
  const favorites = useFavorites();
  if (favorites.isPending) return <PageLoading label="Loading saved chargers…" />;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Saved chargers</h1>
        <p className="text-muted-foreground">Chargers you saved, to book them again quickly.</p>
      </div>
      <FormError error={favorites.error} title="Could not load saved chargers" />
      {favorites.data?.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <Heart className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            No saved chargers yet. Tap Save on a charger’s page.
          </p>
          <Button asChild size="sm">
            <Link to="/find">Find a charger</Link>
          </Button>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {favorites.data?.map((charger) => (
          <ResultCard key={charger.id} charger={charger} />
        ))}
      </ul>
    </div>
  );
}
