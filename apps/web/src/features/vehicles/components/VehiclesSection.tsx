import { CONNECTORS, type VehicleDto } from '@ev-share/shared';
import { Car, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '@/components/form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useCreateVehicle, useDeleteVehicle, useUpdateVehicle, useVehicles } from '../hooks';
import { VehicleForm } from './VehicleForm';

const kw = (value: number) => `${value.toLocaleString('en-IN')} kW`;

function VehicleSummary({ vehicle }: { vehicle: VehicleDto }) {
  const makeModel = [vehicle.make, vehicle.model].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{vehicle.nickname}</h3>
        {vehicle.isDefault && <Badge>Default</Badge>}
      </div>
      {makeModel && <p className="text-sm text-muted-foreground">{makeModel}</p>}
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Battery</dt>
          <dd>{vehicle.batteryCapacityKwh.toLocaleString('en-IN')} kWh</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">AC max</dt>
          <dd>{kw(vehicle.maxAcKw)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">DC max</dt>
          <dd>{vehicle.maxDcKw === null ? 'No DC' : kw(vehicle.maxDcKw)}</dd>
        </div>
      </dl>
      <ul className="flex flex-wrap gap-1.5" aria-label="Connectors">
        {vehicle.connectorTypes.map((type) => (
          <li key={type}>
            <Badge variant="outline">{CONNECTORS[type].label}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VehicleItem({ vehicle }: { vehicle: VehicleDto }) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const update = useUpdateVehicle();
  const remove = useDeleteVehicle();

  if (editing) {
    return (
      <li className="rounded-lg border p-4">
        <VehicleForm
          vehicle={vehicle}
          submitLabel="Save changes"
          pending={update.isPending}
          error={update.error}
          onCancel={() => {
            update.reset();
            setEditing(false);
          }}
          onSubmit={(input, onServerError) =>
            update.mutate(
              { id: vehicle.id, input },
              { onSuccess: () => setEditing(false), onError: onServerError },
            )
          }
        />
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-start sm:justify-between">
      <VehicleSummary vehicle={vehicle} />
      <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label={`Edit ${vehicle.nickname}`}
            onClick={() => setEditing(true)}
          >
            <Pencil aria-hidden="true" />
            Edit
          </Button>
          {confirmingDelete ? (
            <>
              <Button
                variant="destructive"
                size="sm"
                disabled={remove.isPending}
                onClick={() => remove.mutate(vehicle.id)}
              >
                {remove.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
                Confirm delete
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmingDelete(false)}>
                Keep
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Delete ${vehicle.nickname}`}
              onClick={() => setConfirmingDelete(true)}
            >
              <Trash2 aria-hidden="true" />
              Delete
            </Button>
          )}
        </div>
        <FormError error={remove.error} title="Could not delete the vehicle" />
      </div>
    </li>
  );
}

export function VehiclesSection() {
  const vehicles = useVehicles();
  const create = useCreateVehicle();
  const [adding, setAdding] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>My vehicles</h2>
        </CardTitle>
        <CardDescription>
          Used to show which chargers fit your car and how fast it can actually charge.
        </CardDescription>
        {!adding && (
          <CardAction>
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              Add vehicle
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {adding && (
          <div className="rounded-lg border border-primary/40 p-4">
            <VehicleForm
              submitLabel="Add vehicle"
              pending={create.isPending}
              error={create.error}
              onCancel={() => {
                create.reset();
                setAdding(false);
              }}
              onSubmit={(input, onServerError) =>
                create.mutate(input, { onSuccess: () => setAdding(false), onError: onServerError })
              }
            />
          </div>
        )}

        {vehicles.isPending && (
          <div role="status" className="flex justify-center py-6 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            <span className="sr-only">Loading vehicles…</span>
          </div>
        )}
        {vehicles.isError && <FormError error={vehicles.error} title="Could not load vehicles" />}
        {vehicles.data?.length === 0 && !adding && (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
            <Car className="size-6" aria-hidden="true" />
            <p>No vehicles yet. Add one to see compatible chargers.</p>
          </div>
        )}
        {vehicles.data && vehicles.data.length > 0 && (
          <ul className="flex flex-col gap-3">
            {vehicles.data.map((vehicle) => (
              <VehicleItem key={vehicle.id} vehicle={vehicle} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
