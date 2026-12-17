import { Link, useNavigate } from 'react-router';
import { ChargerForm } from '../components/ChargerForm';
import { useCreateCharger } from '../hooks';

export function NewChargerPage() {
  const navigate = useNavigate();
  const create = useCreateCharger();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-1">
        <Link
          to="/host"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          ← Hosting
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Add a charger</h1>
        <p className="text-sm text-muted-foreground">
          Saved as a private draft. You set the weekly schedule and publish on the next screen.
        </p>
      </div>
      <ChargerForm
        submitLabel="Save and set schedule"
        pending={create.isPending}
        error={create.error}
        onCancel={() => void navigate('/host')}
        onSubmit={(values, onServerError) =>
          create.mutate(values, {
            onSuccess: (charger) => void navigate(`/host/chargers/${charger.id}`),
            onError: onServerError,
          })
        }
      />
    </div>
  );
}
