import { Link, useNavigate, useParams } from 'react-router';
import { FormError } from '@/components/form';
import { PageLoading } from '@/components/PageLoading';
import { ChargerForm } from '../components/ChargerForm';
import { useCharger, useUpdateCharger } from '../hooks';

export function EditChargerPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const charger = useCharger(id);
  const update = useUpdateCharger();

  if (charger.isPending) return <PageLoading label="Loading charger…" />;
  if (charger.isError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <FormError error={charger.error} title="Could not load this charger" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-1">
        <Link
          to={`/host/chargers/${id}`}
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          ← {charger.data.title}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Edit charger</h1>
        <p className="text-sm text-muted-foreground">
          Changes apply to new bookings only; existing bookings keep their price and terms.
        </p>
      </div>
      <ChargerForm
        charger={charger.data}
        submitLabel="Save changes"
        pending={update.isPending}
        error={update.error}
        onCancel={() => void navigate(`/host/chargers/${id}`)}
        onSubmit={(input, onServerError) =>
          update.mutate(
            { id, input },
            {
              onSuccess: () => void navigate(`/host/chargers/${id}`),
              onError: onServerError,
            },
          )
        }
      />
    </div>
  );
}
