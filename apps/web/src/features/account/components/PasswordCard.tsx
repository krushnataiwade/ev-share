import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ChangePasswordInput,
  changePasswordSchema,
  PASSWORD_MIN_LENGTH,
} from '@ev-share/shared';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormError, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useChangePassword } from '@/features/auth/hooks';
import { applyServerFieldErrors } from '@/lib/forms';

export function PasswordCard() {
  const change = useChangePassword();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const onSubmit = handleSubmit((values) => {
    change.mutate(values, {
      onSuccess: () => reset(),
      onError: (error) =>
        applyServerFieldErrors(error, setError, ['currentPassword', 'newPassword']),
    });
  });

  // Field errors (e.g. a wrong current password) are shown on the field, not as a banner.
  const showBanner = change.isError && Object.keys(errors).length === 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Password</h2>
        </CardTitle>
        <CardDescription>
          Changing your password signs you out everywhere else. This device stays signed in.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {showBanner && <FormError error={change.error} title="Could not change your password" />}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Current password"
              type="password"
              autoComplete="current-password"
              error={errors.currentPassword?.message}
              {...register('currentPassword')}
            />
            <TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
              error={errors.newPassword?.message}
              {...register('newPassword')}
            />
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="outline" disabled={change.isPending}>
              {change.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
              Change password
            </Button>
            {change.isSuccess && (
              <p role="status" className="flex items-center gap-1.5 text-sm text-success">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Password changed. Other devices were signed out.
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
