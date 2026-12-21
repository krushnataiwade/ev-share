import { ChevronRight, PlugZap } from 'lucide-react';
import { Link } from 'react-router';
import { VehiclesSection } from '@/features/vehicles/components/VehiclesSection';
import { useAuthStore } from '@/stores/auth';
import { DeleteAccountCard } from '../components/DeleteAccountCard';
import { PasswordCard } from '../components/PasswordCard';
import { ProfileCard } from '../components/ProfileCard';

export function AccountPage() {
  // RequireAuth guarantees a user here.
  const user = useAuthStore((s) => s.user);
  if (!user) return null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>
        <p className="text-sm text-muted-foreground">Signed in as {user.email}</p>
      </div>
      <ProfileCard user={user} />
      <VehiclesSection />
      <Link
        to="/host"
        className="flex items-center gap-4 rounded-xl border bg-card p-5 transition-colors hover:bg-accent/50"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <PlugZap className="size-5" aria-hidden="true" />
        </span>
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="font-medium">
            {user.roles.includes('HOST') ? 'Hosting' : 'Share your charger'}
          </span>
          <span className="text-sm text-muted-foreground">
            {user.roles.includes('HOST')
              ? 'Manage your chargers, schedules and visibility.'
              : 'List the charger you already have and choose when drivers can book it.'}
          </span>
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </Link>
      <PasswordCard />
      <DeleteAccountCard />
    </div>
  );
}
