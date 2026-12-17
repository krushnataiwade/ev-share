import { zodResolver } from '@hookform/resolvers/zod';
import {
  AMENITIES,
  AMENITY_LABELS,
  type ChargerDto,
  CONNECTOR_TYPES,
  CONNECTORS,
  connectorSupports,
  type CreateChargerInput,
  createChargerSchema,
  MAX_BOOKING_MINUTES,
  MIN_BOOKING_MINUTES,
  paiseToRupees,
  rupeesToPaise,
  SLOT_MINUTES,
} from '@ev-share/shared';
import { Check, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { type ComponentProps, type FormEvent, useEffect, useState } from 'react';
import {
  Controller,
  type DefaultValues,
  type FieldErrors,
  useForm,
  useWatch,
} from 'react-hook-form';
import { FieldShell, FormError, SelectField, TextareaField, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { fieldErrors } from '@/lib/api';
import { applyServerFieldErrors, toNumber } from '@/lib/forms';
import { formatDuration } from '../format';
import { LocationPicker } from './LocationPicker';

type Values = CreateChargerInput;
type FieldName = keyof Values & string;

const STEPS: { title: string; fields: FieldName[] }[] = [
  { title: 'Basics', fields: ['title', 'description'] },
  {
    title: 'Location',
    fields: ['addressLine', 'locality', 'city', 'state', 'postalCode', 'latitude', 'longitude'],
  },
  {
    title: 'Charger & price',
    fields: [
      'chargerType',
      'powerKw',
      'connectorTypes',
      'pricingModel',
      'priceAmount',
      'bookingMode',
      'minBookingMinutes',
      'maxBookingMinutes',
    ],
  },
  {
    title: 'Access & extras',
    fields: ['amenities', 'accessInstructions', 'safetyInstructions'],
  },
];
const ALL_FIELDS = STEPS.flatMap((step) => step.fields);

const DURATION_OPTIONS = Array.from(
  { length: (MAX_BOOKING_MINUTES - MIN_BOOKING_MINUTES) / SLOT_MINUTES + 1 },
  (_, i) => {
    const minutes = MIN_BOOKING_MINUTES + i * SLOT_MINUTES;
    return { value: minutes, label: formatDuration(minutes) };
  },
);

function toFormValues(charger?: ChargerDto): DefaultValues<Values> {
  if (!charger?.privateDetails) {
    return {
      title: '',
      description: '',
      addressLine: '',
      locality: '',
      city: '',
      state: '',
      postalCode: '',
      chargerType: 'AC',
      connectorTypes: [],
      pricingModel: 'PER_HOUR',
      bookingMode: 'REQUEST',
      minBookingMinutes: MIN_BOOKING_MINUTES,
      maxBookingMinutes: MAX_BOOKING_MINUTES,
      amenities: [],
      accessInstructions: '',
      safetyInstructions: '',
    };
  }
  const p = charger.privateDetails;
  return {
    title: charger.title,
    description: charger.description,
    addressLine: p.addressLine,
    locality: charger.locality,
    city: charger.city,
    state: charger.state,
    postalCode: p.postalCode,
    latitude: p.latitude,
    longitude: p.longitude,
    chargerType: charger.chargerType,
    powerKw: charger.powerKw,
    connectorTypes: charger.connectorTypes,
    pricingModel: charger.pricingModel,
    priceAmount: charger.priceAmount,
    bookingMode: charger.bookingMode,
    minBookingMinutes: charger.minBookingMinutes,
    maxBookingMinutes: charger.maxBookingMinutes,
    amenities: charger.amenities,
    accessInstructions: p.accessInstructions ?? '',
    safetyInstructions: charger.safetyInstructions ?? '',
  };
}

/** Price typed in rupees (e.g. "18.50"), stored in paise. Keeps the text as typed. */
function RupeeInput({
  value,
  onChange,
  ...props
}: Omit<ComponentProps<typeof Input>, 'value' | 'onChange'> & {
  value: number | undefined;
  onChange: (paise: number | undefined) => void;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(paiseToRupees(value)));
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
        ₹
      </span>
      <Input
        {...props}
        inputMode="decimal"
        className="pl-7"
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          const rupees = Number(next);
          onChange(next.trim() === '' || Number.isNaN(rupees) ? undefined : rupeesToPaise(rupees));
        }}
      />
    </div>
  );
}

/** A labelled group of radio cards. */
function ChoiceGroup<T extends string>({
  legend,
  name,
  value,
  onChange,
  options,
}: {
  legend: string;
  name: string;
  value: T | undefined;
  onChange: (value: T) => void;
  options: { value: T; label: string; description: string }[];
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="mt-1 size-4 accent-primary"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{option.label}</span>
              <span className="text-xs text-muted-foreground">{option.description}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface ChargerFormProps {
  charger?: ChargerDto;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (values: Values, onServerError: (error: unknown) => void) => void;
  onCancel: () => void;
}

export function ChargerForm({
  charger,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: ChargerFormProps) {
  const editing = charger !== undefined;
  const [step, setStep] = useState(0);
  const {
    register,
    control,
    handleSubmit,
    trigger,
    setValue,
    setError,
    getValues,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(createChargerSchema),
    defaultValues: toFormValues(charger),
  });

  const chargerType = useWatch({ control, name: 'chargerType' });
  const pricingModel = useWatch({ control, name: 'pricingModel' });
  const latitude = useWatch({ control, name: 'latitude' });
  const longitude = useWatch({ control, name: 'longitude' });

  // Switching AC ↔ DC drops connectors the new type cannot offer.
  useEffect(() => {
    const current = getValues('connectorTypes');
    const kept = current.filter((connector) => connectorSupports(connector, chargerType));
    if (kept.length !== current.length) setValue('connectorTypes', kept, { shouldDirty: true });
  }, [chargerType, getValues, setValue]);

  const stepWithError = (errs: FieldErrors<Values>) =>
    STEPS.findIndex((s) => s.fields.some((field) => errs[field] !== undefined));

  const goNext = async () => {
    const fields = STEPS[step]?.fields ?? [];
    if (await trigger(fields, { shouldFocus: true })) setStep((s) => s + 1);
  };

  const submit = handleSubmit(
    (values) =>
      onSubmit(values, (serverError) => {
        applyServerFieldErrors(serverError, setError, ALL_FIELDS);
        // Show the first step holding a field the server rejected.
        const rejected = fieldErrors(serverError).map(({ path }) => path.split('.')[0]);
        const index = STEPS.findIndex((s) => s.fields.some((field) => rejected.includes(field)));
        if (index >= 0) setStep(index);
      }),
    (errs) => {
      const index = stepWithError(errs);
      if (index >= 0) setStep(index);
    },
  );

  const isLast = step === STEPS.length - 1;

  /** Enter on an earlier step of a new charger moves on instead of saving half a form. */
  const onFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!editing && !isLast) {
      event.preventDefault();
      void goNext();
      return;
    }
    void submit(event);
  };
  const position =
    latitude !== undefined && longitude !== undefined ? { latitude, longitude } : null;

  return (
    <form onSubmit={onFormSubmit} noValidate className="flex flex-col gap-6">
      <nav aria-label="Form steps">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPS.map((s, index) => {
            const done = index < step;
            const current = index === step;
            const reachable = editing || index <= step;
            return (
              <li key={s.title}>
                <button
                  type="button"
                  disabled={!reachable}
                  onClick={() => setStep(index)}
                  aria-current={current ? 'step' : undefined}
                  className="flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-60 aria-[current=step]:border-primary aria-[current=step]:bg-primary/5"
                >
                  <span
                    className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                      current || done
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {done ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}
                  </span>
                  <span className="truncate font-medium">{s.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Field errors are shown on their fields; the banner is for everything else. */}
      <FormError
        error={fieldErrors(error).length > 0 ? null : error}
        title="Could not save the charger"
      />

      {step === 0 && (
        <section className="flex flex-col gap-4" aria-label="Basics">
          <TextField
            label="Title"
            placeholder="e.g. Covered parking spot with a Type 2 wallbox"
            hint="5–80 characters. Shown in search results."
            error={errors.title?.message}
            {...register('title')}
          />
          <TextareaField
            label="Description"
            rows={5}
            placeholder="What drivers should know: parking, how to reach the charger, cable length…"
            hint="At least 20 characters."
            error={errors.description?.message}
            {...register('description')}
          />
        </section>
      )}

      {step === 1 && (
        <section className="flex flex-col gap-4" aria-label="Location">
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Your street address, PIN code and exact pin stay private. Drivers see only the area
            (within about 300 m) until you confirm their booking.
          </p>
          <TextField
            label="Street address"
            placeholder="Flat/house, building, street"
            autoComplete="street-address"
            error={errors.addressLine?.message}
            {...register('addressLine')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Locality / area"
              placeholder="e.g. Baner"
              hint="Shown publicly."
              error={errors.locality?.message}
              {...register('locality')}
            />
            <TextField
              label="City"
              autoComplete="address-level2"
              error={errors.city?.message}
              {...register('city')}
            />
            <TextField
              label="State"
              autoComplete="address-level1"
              error={errors.state?.message}
              {...register('state')}
            />
            <TextField
              label="PIN code"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              error={errors.postalCode?.message}
              {...register('postalCode')}
            />
          </div>
          <FieldShell
            label="Pin the exact spot"
            error={errors.latitude?.message ?? errors.longitude?.message}
          >
            {() => (
              <LocationPicker
                value={position}
                onChange={({ latitude: lat, longitude: lng }) => {
                  setValue('latitude', lat, { shouldValidate: true, shouldDirty: true });
                  setValue('longitude', lng, { shouldValidate: true, shouldDirty: true });
                }}
              />
            )}
          </FieldShell>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">
              Or type the coordinates
            </summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <TextField
                label="Latitude"
                type="number"
                step="0.000001"
                inputMode="decimal"
                {...register('latitude', { setValueAs: toNumber })}
              />
              <TextField
                label="Longitude"
                type="number"
                step="0.000001"
                inputMode="decimal"
                {...register('longitude', { setValueAs: toNumber })}
              />
            </div>
          </details>
        </section>
      )}

      {step === 2 && (
        <section className="flex flex-col gap-5" aria-label="Charger and price">
          <Controller
            control={control}
            name="chargerType"
            render={({ field }) => (
              <ChoiceGroup
                legend="Charger type"
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: 'AC', label: 'AC', description: 'Wallboxes and sockets, up to 22 kW' },
                  { value: 'DC', label: 'DC', description: 'Fast chargers, usually 15 kW and up' },
                ]}
              />
            )}
          />
          <TextField
            label="Power (kW)"
            type="number"
            step="0.1"
            inputMode="decimal"
            placeholder={chargerType === 'DC' ? 'e.g. 30' : 'e.g. 7.4'}
            hint={
              chargerType === 'DC'
                ? 'The rated output of the DC charger.'
                : 'Common AC values: 3.3, 7.4, 11 or 22 kW.'
            }
            error={errors.powerKw?.message}
            className="sm:max-w-xs"
            {...register('powerKw', { setValueAs: toNumber })}
          />
          <Controller
            control={control}
            name="connectorTypes"
            render={({ field, fieldState }) => (
              <fieldset
                className="flex flex-col gap-2"
                aria-describedby={fieldState.error ? 'charger-connector-error' : undefined}
              >
                <legend className="mb-2 text-sm font-medium">Connectors</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {CONNECTOR_TYPES.filter((type) => connectorSupports(type, chargerType)).map(
                    (type) => {
                      const id = `charger-connector-${type}`;
                      return (
                        <div key={type} className="flex items-start gap-2">
                          <Checkbox
                            id={id}
                            checked={field.value.includes(type)}
                            onCheckedChange={(next) =>
                              field.onChange(
                                next === true
                                  ? [...field.value, type]
                                  : field.value.filter((value) => value !== type),
                              )
                            }
                          />
                          <Label
                            htmlFor={id}
                            className="flex flex-col items-start gap-0.5 font-normal"
                          >
                            <span className="font-medium">{CONNECTORS[type].label}</span>
                            <span className="text-xs text-muted-foreground">
                              {CONNECTORS[type].description}
                            </span>
                          </Label>
                        </div>
                      );
                    },
                  )}
                </div>
                {fieldState.error && (
                  <p id="charger-connector-error" className="text-xs font-medium text-destructive">
                    {fieldState.error.message}
                  </p>
                )}
              </fieldset>
            )}
          />
          <Controller
            control={control}
            name="pricingModel"
            render={({ field }) => (
              <ChoiceGroup
                legend="How you charge"
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                options={[
                  {
                    value: 'PER_HOUR',
                    label: 'Per hour',
                    description: 'Simple: time parked at the charger',
                  },
                  {
                    value: 'PER_KWH',
                    label: 'Per kWh',
                    description: 'By energy delivered (estimated)',
                  },
                ]}
              />
            )}
          />
          <Controller
            control={control}
            name="priceAmount"
            render={({ field, fieldState }) => (
              <FieldShell
                label={pricingModel === 'PER_KWH' ? 'Price per kWh' : 'Price per hour'}
                hint="Enter 0 to offer charging for free."
                error={fieldState.error?.message}
                className="sm:max-w-xs"
              >
                {(controlProps) => (
                  <RupeeInput
                    {...controlProps}
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                )}
              </FieldShell>
            )}
          />
          <Controller
            control={control}
            name="bookingMode"
            render={({ field }) => (
              <ChoiceGroup
                legend="Bookings"
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                options={[
                  {
                    value: 'REQUEST',
                    label: 'I approve each request',
                    description: 'Recommended for home chargers',
                  },
                  {
                    value: 'INSTANT',
                    label: 'Instant booking',
                    description: 'Free slots are confirmed at once',
                  },
                ]}
              />
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Shortest booking"
              options={DURATION_OPTIONS}
              error={errors.minBookingMinutes?.message}
              {...register('minBookingMinutes', { setValueAs: Number })}
            />
            <SelectField
              label="Longest booking"
              options={DURATION_OPTIONS}
              error={errors.maxBookingMinutes?.message}
              {...register('maxBookingMinutes', { setValueAs: Number })}
            />
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="flex flex-col gap-5" aria-label="Access and amenities">
          <Controller
            control={control}
            name="amenities"
            render={({ field }) => {
              const selected = field.value ?? [];
              return (
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 text-sm font-medium">Amenities (optional)</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {AMENITIES.map((amenity) => {
                      const id = `charger-amenity-${amenity}`;
                      return (
                        <div key={amenity} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={selected.includes(amenity)}
                            onCheckedChange={(next) =>
                              field.onChange(
                                next === true
                                  ? [...selected, amenity]
                                  : selected.filter((value) => value !== amenity),
                              )
                            }
                          />
                          <Label htmlFor={id} className="font-normal">
                            {AMENITY_LABELS[amenity]}
                          </Label>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              );
            }}
          />
          <TextareaField
            label="Access instructions (private)"
            rows={3}
            placeholder="e.g. Ask the guard for bay 14; the socket key is with him."
            hint="Shared only with drivers whose booking you confirmed."
            error={errors.accessInstructions?.message}
            {...register('accessInstructions')}
          />
          <TextareaField
            label="Safety notes (optional)"
            rows={3}
            placeholder="e.g. Please do not unplug other vehicles. Cable is 5 m."
            hint="Shown publicly."
            error={errors.safetyInstructions?.message}
            {...register('safetyInstructions')}
          />
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Button
          type="button"
          variant="ghost"
          onClick={step === 0 ? onCancel : () => setStep(step - 1)}
        >
          {step === 0 ? (
            'Cancel'
          ) : (
            <>
              <ChevronLeft aria-hidden="true" />
              Back
            </>
          )}
        </Button>
        <div className="flex flex-wrap gap-2">
          {editing && !isLast && (
            <Button type="submit" variant="outline" disabled={pending}>
              {submitLabel}
            </Button>
          )}
          {/* Separate keys: reusing one <button> would let the click on Next submit it. */}
          {isLast ? (
            <Button key="submit" type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
              {submitLabel}
            </Button>
          ) : (
            <Button key="next" type="button" onClick={() => void goNext()}>
              Next
              <ChevronRight aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
