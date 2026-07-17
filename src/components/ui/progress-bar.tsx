/**
 * Progress Bar UI Component
 *
 * Horizontal bar showing percentage completion with color-coded fills.
 * Used for token usage display, upload progress, etc.
 *
 * @see docs/09-UI-UX-SPECIFICATION.md — Dashboard layout
 *
 * Sprint: S2.03 — Token UI & Balance
 */

'use client';

import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ProgressVariant = 'default' | 'success' | 'warning' | 'error' | 'auto';

export interface ProgressBarProps extends HTMLAttributes<HTMLDivElement> {
  /** Current value (0–100) */
  value: number;
  /** Maximum value. Default 100. */
  max?: number;
  /** Visual variant. 'auto' picks based on percentage thresholds. */
  variant?: ProgressVariant;
  /** Height preset */
  size?: 'sm' | 'md' | 'lg';
  /** Show percentage label inside the bar */
  showLabel?: boolean;
  /** Accessible label for screen readers */
  label?: string;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const fillVariants: Record<Exclude<ProgressVariant, 'auto'>, string> = {
  default: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  error: 'bg-error',
};

const sizeStyles: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-1.5',
  md: 'h-2.5',
  lg: 'h-4',
};

/**
 * Determine variant automatically based on percentage.
 * >=75% → error (high usage), 50–74% → warning, <50% → success
 *
 * Note: For token usage, higher % = more consumed = worse,
 * so the color scale is inverted from the balance badge.
 */
function autoVariant(percentage: number): Exclude<ProgressVariant, 'auto'> {
  if (percentage >= 90) return 'error';
  if (percentage >= 70) return 'warning';
  return 'success';
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Horizontal progress bar with optional auto-coloring.
 *
 * @example
 *   <ProgressBar value={75} variant="auto" size="md" />
 */
export const ProgressBar = forwardRef<HTMLDivElement, ProgressBarProps>(
  (
    {
      value,
      max = 100,
      variant = 'default',
      size = 'md',
      showLabel = false,
      label,
      className,
      ...props
    },
    ref,
  ) => {
    const percentage = max > 0 ? Math.min(Math.max((value / max) * 100, 0), 100) : 0;
    const resolvedVariant = variant === 'auto' ? autoVariant(percentage) : variant;

    return (
      <div
        ref={ref}
        role="progressbar"
        aria-valuenow={Math.round(percentage)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? `${Math.round(percentage)}% complete`}
        className={cn(
          'bg-border/50 w-full overflow-hidden rounded-full',
          sizeStyles[size],
          className,
        )}
        {...props}
      >
        <div
          className={cn(
            'h-full rounded-full transition-all duration-300 ease-out',
            fillVariants[resolvedVariant],
            showLabel && 'flex items-center justify-end',
          )}
          style={{ width: `${percentage}%` }}
        >
          {showLabel && percentage >= 10 && (
            <span className="text-on-primary pr-2 text-[10px] leading-none font-bold">
              {Math.round(percentage)}%
            </span>
          )}
        </div>
      </div>
    );
  },
);

ProgressBar.displayName = 'ProgressBar';
