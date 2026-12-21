import { type FormEvent, useState } from 'react';
import { FormError } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAdminAction } from './hooks';

/** A button that first asks for a reason (stored in the audit log), then runs the change. */
export function ActionWithReason({
  label,
  run,
  variant = 'outline',
  optional = false,
}: {
  label: string;
  run: (reason: string) => Promise<unknown>;
  variant?: 'outline' | 'destructive';
  optional?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const action = useAdminAction(run);
  if (!open) {
    return (
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    action.mutate(reason, { onSuccess: () => setOpen(false) });
  };
  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-2 rounded-md border p-2">
      <Input
        aria-label={`${optional ? 'Note' : 'Reason'} for “${label}”`}
        placeholder={optional ? 'Note (optional)' : 'Reason (saved in the audit log)'}
        value={reason}
        maxLength={500}
        autoFocus
        onChange={(event) => setReason(event.target.value)}
      />
      <FormError error={action.error} title="Could not save" />
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          variant={variant}
          disabled={action.isPending || (!optional && reason.trim().length < 5)}
        >
          {action.isPending ? 'Saving…' : `Confirm: ${label}`}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
