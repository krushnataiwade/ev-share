import { ShieldCheck } from 'lucide-react';
import { SAFETY_CHECKS } from '../safety';

/** Every box must be ticked before a host can publish (see the terms of use). */
export function SafetyChecklist({
  checked,
  onChange,
}: {
  checked: boolean[];
  onChange: (checked: boolean[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <legend className="flex items-center gap-1.5 px-1 font-medium">
        <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
        Safety checklist
      </legend>
      {SAFETY_CHECKS.map((text, index) => (
        <label key={text} className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={checked[index] ?? false}
            onChange={(event) =>
              onChange(
                SAFETY_CHECKS.map((_, i) => (i === index ? event.target.checked : !!checked[i])),
              )
            }
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          {text}
        </label>
      ))}
    </fieldset>
  );
}
