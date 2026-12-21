import { REPORT_CATEGORIES, REPORT_CATEGORY_LABELS, type ReportCategory } from '@ev-share/shared';
import { Flag } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { FormError, TextareaField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/stores/auth';
import { useReport } from '../hooks';

/** "Report a problem": a short form for the EV Share team (signed-in users only). */
export function ReportProblem({
  chargerId,
  bookingId,
}: {
  chargerId?: string;
  bookingId?: string;
}) {
  const signedIn = useAuthStore((s) => s.user !== null);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [description, setDescription] = useState('');
  const report = useReport();
  if (!signedIn) return null;

  if (report.isSuccess) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Thank you. The EV Share team will look at your report.
      </p>
    );
  }
  if (!open) {
    return (
      <Button variant="ghost" size="sm" className="self-start" onClick={() => setOpen(true)}>
        <Flag aria-hidden="true" />
        Report a problem
      </Button>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!category) return;
    report.mutate({ chargerId, bookingId, category, description });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-lg border p-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">What went wrong?</legend>
        {REPORT_CATEGORIES.map((value) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="report-category"
              value={value}
              checked={category === value}
              onChange={() => setCategory(value)}
              className="size-4 accent-primary"
            />
            {REPORT_CATEGORY_LABELS[value]}
          </label>
        ))}
      </fieldset>
      <TextareaField
        label="Tell us more"
        hint="At least 10 characters. In danger? Call 112 first."
        value={description}
        maxLength={1000}
        onChange={(event) => setDescription(event.target.value)}
      />
      <FormError error={report.error} title="Could not send the report" />
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={!category || description.trim().length < 10 || report.isPending}
        >
          {report.isPending ? 'Sending…' : 'Send report'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
