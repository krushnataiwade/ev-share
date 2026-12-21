import type { ReactNode } from 'react';
import { cn } from 'cn';

interface RingProps {
  /** 0–100: how much of the ring is filled. */
  value: number;
  /** Outer size in pixels. */
  size?: number;
  /** Stroke width in pixels. */
  thickness?: number;
  /** Optional 0–100 position of a small marker dot, e.g. the target charge. */
  marker?: number;
  className?: string;
  children?: ReactNode;
}

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/**
 * A round gauge (match score, battery). Purely visual: it is aria-hidden, so the
 * caller must say the same value in text or on a wrapping role="progressbar".
 */
export function Ring({ value, size = 48, thickness = 5, marker, className, children }: RingProps) {
  const centre = size / 2;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const filled = (clamp(value) / 100) * circumference;
  const angle = marker === undefined ? 0 : (clamp(marker) / 100) * 2 * Math.PI - Math.PI / 2;

  return (
    <span
      className={cn('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        fill="none"
        aria-hidden="true"
        className="absolute inset-0"
      >
        <circle
          cx={centre}
          cy={centre}
          r={radius}
          strokeWidth={thickness}
          className="stroke-muted"
        />
        <circle
          cx={centre}
          cy={centre}
          r={radius}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
          transform={`rotate(-90 ${centre} ${centre})`}
          className="stroke-primary transition-[stroke-dasharray] duration-700 motion-reduce:transition-none"
        />
        {marker !== undefined && (
          <circle
            cx={centre + radius * Math.cos(angle)}
            cy={centre + radius * Math.sin(angle)}
            r={thickness / 2 + 1.5}
            strokeWidth={2}
            className="fill-foreground stroke-card"
          />
        )}
      </svg>
      <span className="relative grid place-items-center">{children}</span>
    </span>
  );
}
