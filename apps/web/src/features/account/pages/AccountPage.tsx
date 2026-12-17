import { VehiclesSection } from '@/features/vehicles/components/VehiclesSection';
import { useAuthStore } from '@/stores/auth';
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
      <PasswordCard />
    </div>
  );
}
