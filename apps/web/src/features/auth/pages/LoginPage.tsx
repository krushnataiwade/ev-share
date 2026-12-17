import { zodResolver } from '@hookform/resolvers/zod';
import { type LoginInput, loginSchema } from '@ev-share/shared';
import { Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { FormError, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { applyServerFieldErrors } from '@/lib/forms';
import { AuthCard } from '../components/AuthCard';
import { useLogin } from '../hooks';

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const login = useLogin();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  // On success the session store flips to "authenticated" and the GuestOnly guard
  // forwards the user to ?next= (or /account).
  const onSubmit = handleSubmit((values) => {
    login.mutate(values, {
      onError: (error) => applyServerFieldErrors(error, setError, ['email', 'password']),
    });
  });

  const next = searchParams.get('next');
  const registerHref = next ? `/register?next=${encodeURIComponent(next)}` : '/register';

  return (
    <AuthCard
      title="Sign in"
      description="Welcome back. Sign in to manage your vehicles and bookings."
      footer={
        <>
          New to EV Share?{' '}
          <Link
            to={registerHref}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormError error={login.error} title="Could not sign you in" />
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
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" disabled={login.isPending} className="mt-2">
          {login.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          Sign in
        </Button>
      </form>
    </AuthCard>
  );
}
