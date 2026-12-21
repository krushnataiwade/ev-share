import { PlugZap, Zap } from 'lucide-react';
import { cn } from 'cn';

/** A plug on a cable with current flowing along it: the loading indicator. */
export function CableLoader({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 24"
      className={cn('h-6 w-16 text-primary', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M2 12 C 14 2, 22 22, 36 12" className="opacity-25" />
      <path d="M2 12 C 14 2, 22 22, 36 12" className="ev-current" />
      <rect x="37" y="6" width="12" height="12" rx="2.5" />
      <path d="M49 9h5M49 15h5" />
      <path d="M44 8.5l-2.2 3.7h3l-2.2 3.6" strokeWidth="1.5" className="ev-glow" />
    </svg>
  );
}

/** A plug sliding into its socket with a spark, for "it's on": a confirmed booking, a check-in. */
export function PlugInMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'relative inline-grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary',
        className,
      )}
      aria-hidden="true"
    >
      <PlugZap className="ev-plug-in size-5" />
      <Zap className="ev-spark absolute -top-0.5 -right-0.5 size-3.5 fill-amber-400 text-amber-400" />
    </span>
  );
}
