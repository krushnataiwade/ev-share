import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { FormError, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

/** Deletes the account after the password is typed again. Cannot be undone. */
export function DeleteAccountCard() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const clear = useAuthStore((s) => s.clear);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: () =>
      apiRequest<void>('/users/me', { method: 'DELETE', body: JSON.stringify({ password }) }),
    onSuccess: async () => {
      await navigate('/', { flushSync: true });
      clear();
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'system' });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    remove.mutate();
  };

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle>
          <h2>Delete account</h2>
        </CardTitle>
        <CardDescription>
          Removes your name, email, phone, cars, saved chargers and notifications, and your
          chargers’ addresses. Past bookings and reviews stay for the other person’s records, shown
          as “Deleted user”. This cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {open ? (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <TextField
              label="Type your password to confirm"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <FormError error={remove.error} title="Could not delete the account" />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="destructive" disabled={!password || remove.isPending}>
                <Trash2 aria-hidden="true" />
                {remove.isPending ? 'Deleting…' : 'Delete my account for good'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Keep my account
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" onClick={() => setOpen(true)}>
            Delete account…
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
