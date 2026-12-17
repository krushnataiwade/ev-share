import { zodResolver } from '@hookform/resolvers/zod';
import { type AuthUser, type UpdateProfileInput, updateProfileSchema } from '@ev-share/shared';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormError, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useUpdateProfile } from '@/features/auth/hooks';
import { applyServerFieldErrors } from '@/lib/forms';

/** An empty phone box means "remove my number". */
const toPhone = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value : null;

export function ProfileCard({ user }: { user: AuthUser }) {
  const update = useUpdateProfile();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { name: user.name, phone: user.phone },
  });

  const onSubmit = handleSubmit((values) => {
    update.mutate(values, {
      onSuccess: (saved) => reset({ name: saved.name, phone: saved.phone }),
      onError: (error) => applyServerFieldErrors(error, setError, ['name', 'phone']),
    });
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Profile</h2>
        </CardTitle>
        <CardDescription>
          Your name appears on your bookings. Your phone number is never shown publicly.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <FormError error={update.error} title="Could not save your profile" />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Full name"
              autoComplete="name"
              error={errors.name?.message}
              {...register('name')}
            />
            <TextField
              label="Phone (optional)"
              type="tel"
              autoComplete="tel"
              placeholder="+91 98765 43210"
              error={errors.phone?.message}
              {...register('phone', { setValueAs: toPhone })}
            />
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={update.isPending || !isDirty}>
              {update.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
              Save profile
            </Button>
            {update.isSuccess && !isDirty && (
              <p role="status" className="flex items-center gap-1.5 text-sm text-success">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Saved
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
