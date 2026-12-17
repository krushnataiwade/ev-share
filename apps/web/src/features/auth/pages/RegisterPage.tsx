import { zodResolver } from '@hookform/resolvers/zod';
import { PASSWORD_MIN_LENGTH, type RegisterInput, registerSchema } from '@ev-share/shared';
import { Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { FormError, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { applyServerFieldErrors } from '@/lib/forms';
import { AuthCard } from '../components/AuthCard';
import { useRegister } from '../hooks';

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const signUp = useRegister();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  const onSubmit = handleSubmit((values) => {
    signUp.mutate(values, {
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'CONFLICT') {
          setError('email', { type: 'server', message: error.message });
          return;
        }
        applyServerFieldErrors(error, setError, ['name', 'email', 'password']);
      },
    });
  });

  // A duplicate email is shown on the field itself, so the banner is only for other failures.
  const bannerError =
    signUp.error instanceof ApiError && signUp.error.code === 'CONFLICT' ? null : signUp.error;
  const next = searchParams.get('next');
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : '/login';

  return (
    <AuthCard
      title="Create your account"
      description="One account to book chargers and, later, to share your own."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to={loginHref}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormError error={bannerError} title="Could not create your account" />
        <TextField
          label="Full name"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short phrase of unrelated words works well.`}
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" disabled={signUp.isPending} className="mt-2">
          {signUp.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          Create account
        </Button>
      </form>
    </AuthCard>
  );
}
