'use client';

import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * Badge Component
 * Reference: 09-UI-UX-SPECIFICATION.md Section 5.5
 * Sprint: S1.08 — Dashboard Shell
 * ----------------------------------------------------------------- */

export type BadgeVariant = 'default' | 'success' | 'warning' | 'error' | 'info';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** Color variant */
  variant?: BadgeVariant;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: 'bg-primary/10 text-primary',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  error: 'bg-error/10 text-error',
  info: 'bg-info/10 text-info',
};

/**
 * Small inline badge for labels, counts, or status indicators.
 *
 * Uses pill shape (--radius-pill) and semantic color variants.
 */
export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
  ({ variant = 'default', className, children, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(
          'rounded-pill text-caption inline-flex items-center gap-1 px-2.5 py-0.5 font-semibold',
          variantStyles[variant],
          className,
        )}
        {...props}
      >
        {children}
      </span>
    );
  },
);

Badge.displayName = 'Badge';

// ---------------------------------------------------------------------------
// Token Badge (specialised for token balance display)
// ---------------------------------------------------------------------------

export interface TokenBadgeProps extends Omit<BadgeProps, 'variant'> {
  /** Current token balance */
  balance: number;
  /** Total token limit (for percentage-based colouring) */
  limit?: number;
}

/**
 * Returns the badge variant based on token balance percentage.
 * 75–100% → success, 25–74% → warning, 0–24% → error
 */
function getTokenVariant(balance: number, limit?: number): BadgeVariant {
  if (!limit || limit <= 0) return balance > 0 ? 'success' : 'error';
  const percentage = (balance / limit) * 100;
  if (percentage >= 75) return 'success';
  if (percentage >= 25) return 'warning';
  return 'error';
}

/**
 * Format a number with comma separators.
 *   8500 → "8,500"
 */
function formatTokenBalance(balance: number): string {
  return new Intl.NumberFormat('en-US').format(balance);
}

/**
 * Token balance badge — automatically colour-coded based on remaining balance percentage.
 *
 * @see 09-UI-UX-SPECIFICATION.md Section 5.5 — Token Balance Indicator
 */
export const TokenBadge = forwardRef<HTMLSpanElement, TokenBadgeProps>(
  ({ balance, limit, className, ...props }, ref) => {
    const variant = getTokenVariant(balance, limit);

    return (
      <Badge ref={ref} variant={variant} className={cn('cursor-default', className)} {...props}>
        {formatTokenBalance(balance)} tokens
      </Badge>
    );
  },
);

TokenBadge.displayName = 'TokenBadge';
