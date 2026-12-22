import { zodResolver } from '@hookform/resolvers/zod';
import {
  CONNECTOR_TYPES,
  CONNECTORS,
  type CreateVehicleInput,
  createVehicleSchema,
  type VehicleDto,
} from '@ev-share/shared';
import { Loader2 } from 'lucide-react';
import { Controller, type DefaultValues, useForm } from 'react-hook-form';
import { FormError, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { applyServerFieldErrors, toNumber, toNumberOrNull } from '@/lib/forms';

const FIELDS = [
  'nickname',
  'make',
  'model',
  'registrationNumber',
  'batteryCapacityKwh',
  'maxAcKw',
  'maxDcKw',
  'connectorTypes',
  'isDefault',
] as const;

function toFormValues(vehicle?: VehicleDto): DefaultValues<CreateVehicleInput> {
  if (!vehicle) {
    // Battery and AC power start empty; the resolver reports them as missing.
    return {
      nickname: '',
      make: '',
      model: '',
      registrationNumber: '',
      maxDcKw: null,
      connectorTypes: [],
      isDefault: false,
    };
  }
  return {
    nickname: vehicle.nickname,
    make: vehicle.make ?? '',
    model: vehicle.model ?? '',
    registrationNumber: vehicle.registrationNumber ?? '',
    batteryCapacityKwh: vehicle.batteryCapacityKwh,
    maxAcKw: vehicle.maxAcKw,
    maxDcKw: vehicle.maxDcKw,
    connectorTypes: vehicle.connectorTypes,
    isDefault: vehicle.isDefault,
  };
}

interface VehicleFormProps {
  vehicle?: VehicleDto;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (values: CreateVehicleInput, onServerError: (error: unknown) => void) => void;
  onCancel: () => void;
}

export function VehicleForm({
  vehicle,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: VehicleFormProps) {
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CreateVehicleInput>({
    resolver: zodResolver(createVehicleSchema),
    defaultValues: toFormValues(vehicle),
  });

  const submit = handleSubmit((values) =>
    onSubmit(values, (serverError) => applyServerFieldErrors(serverError, setError, FIELDS)),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError error={error} title="Could not save the vehicle" />
      <TextField
        label="Nickname"
        placeholder="e.g. Family Nexon"
        error={errors.nickname?.message}
        {...register('nickname')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Make (optional)"
          placeholder="e.g. Tata"
          error={errors.make?.message}
          {...register('make')}
        />
        <TextField
          label="Model (optional)"
          placeholder="e.g. Nexon EV LR"
          error={errors.model?.message}
          {...register('model')}
        />
      </div>
      <TextField
        label="Vehicle number (optional)"
        placeholder="e.g. MH 12 AB 1234"
        autoCapitalize="characters"
        hint="Shown on the society gate pass so the guard can let you in."
        error={errors.registrationNumber?.message}
        {...register('registrationNumber')}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label="Battery (kWh)"
          type="number"
          inputMode="decimal"
          step="0.1"
          error={errors.batteryCapacityKwh?.message}
          {...register('batteryCapacityKwh', { setValueAs: toNumber })}
        />
        <TextField
          label="Max AC power (kW)"
          type="number"
          inputMode="decimal"
          step="0.01"
          hint="The on-board or portable charger limit (580 W = 0.58)."
          error={errors.maxAcKw?.message}
          {...register('maxAcKw', { setValueAs: toNumber })}
        />
        <TextField
          label="Max DC power (kW)"
          type="number"
          inputMode="decimal"
          step="0.1"
          hint="Leave empty if the car has no DC fast charging."
          error={errors.maxDcKw?.message}
          {...register('maxDcKw', { setValueAs: toNumberOrNull })}
        />
      </div>

      <Controller
        control={control}
        name="connectorTypes"
        render={({ field, fieldState }) => (
          <fieldset
            className="flex flex-col gap-2"
            aria-describedby={fieldState.error ? 'connector-error' : undefined}
          >
            <legend className="mb-2 text-sm font-medium">Connectors the vehicle accepts</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {CONNECTOR_TYPES.map((type) => {
                const id = `connector-${vehicle?.id ?? 'new'}-${type}`;
                const checked = field.value.includes(type);
                return (
                  <div key={type} className="flex items-start gap-2">
                    <Checkbox
                      id={id}
                      checked={checked}
                      onCheckedChange={(next) =>
                        field.onChange(
                          next === true
                            ? [...field.value, type]
                            : field.value.filter((value) => value !== type),
                        )
                      }
                      onBlur={field.onBlur}
                    />
                    <Label htmlFor={id} className="flex flex-col items-start gap-0.5 font-normal">
                      <span className="font-medium">
                        {CONNECTORS[type].label}{' '}
                        <span className="text-xs text-muted-foreground">
                          ({CONNECTORS[type].current})
                        </span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {CONNECTORS[type].description}
                      </span>
                    </Label>
                  </div>
                );
              })}
            </div>
            {fieldState.error && (
              <p id="connector-error" className="text-xs font-medium text-destructive">
                {fieldState.error.message}
              </p>
            )}
          </fieldset>
        )}
      />

      <Controller
        control={control}
        name="isDefault"
        render={({ field }) => (
          <div className="flex items-center gap-2">
            <Checkbox
              id={`default-${vehicle?.id ?? 'new'}`}
              checked={field.value === true}
              onCheckedChange={(next) => field.onChange(next === true)}
              disabled={vehicle?.isDefault}
            />
            <Label htmlFor={`default-${vehicle?.id ?? 'new'}`} className="font-normal">
              Use as my default vehicle
            </Label>
          </div>
        )}
      />

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {submitLabel}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
