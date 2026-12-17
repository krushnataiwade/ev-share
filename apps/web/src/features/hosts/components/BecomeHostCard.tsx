import { zodResolver } from '@hookform/resolvers/zod';
import { type BecomeHostInput, becomeHostSchema } from '@ev-share/shared';
import { Loader2, Lock, PlugZap, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormError, TextareaField, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { applyServerFieldErrors } from '@/lib/forms';
import { useAuthStore } from '@/stores/auth';
import { useBecomeHost } from '../hooks';

const POINTS = [
  { icon: PlugZap, text: 'List your charger and choose the hours it is free.' },
  { icon: ShieldCheck, text: 'Approve each booking request, or allow instant booking.' },
  { icon: Lock, text: 'Your exact address stays private until you confirm a booking.' },
];

export function BecomeHostCard() {
  const userName = useAuthStore((s) => s.user?.name ?? '');
  const becomeHost = useBecomeHost();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<BecomeHostInput>({
    resolver: zodResolver(becomeHostSchema),
    defaultValues: { displayName: userName, bio: '' },
  });

  const onSubmit = handleSubmit((values) =>
    becomeHost.mutate(values, {
      onError: (error) => applyServerFieldErrors(error, setError, ['displayName', 'bio']),
    }),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl">Share your charger</h2>
        </CardTitle>
        <CardDescription>Earn from the charger you already have, on your terms.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <ul className="flex flex-col gap-3">
          {POINTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3 text-sm">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="pt-1.5">{text}</span>
            </li>
          ))}
        </ul>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 border-t pt-5">
          <FormError error={becomeHost.error} title="Could not set up hosting" />
          <TextField
            label="Host name shown to drivers"
            hint="Your first name or your society’s name works well."
            error={errors.displayName?.message}
            {...register('displayName')}
          />
          <TextareaField
            label="About you (optional)"
            rows={3}
            placeholder="e.g. Covered parking in a gated society; I usually reply within an hour."
            error={errors.bio?.message}
            {...register('bio')}
          />
          <Button type="submit" disabled={becomeHost.isPending} className="self-start">
            {becomeHost.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
            Become a host
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
