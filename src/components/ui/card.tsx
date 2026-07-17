'use client';

import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * Card Component
 * Reference: 09-UI-UX-SPECIFICATION.md Section 5.3
 * Sprint: S1.02 — Design System Foundation
 * ----------------------------------------------------------------- */

export type CardPadding = 'none' | 'compact' | 'standard';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Enable hover shadow effect for clickable cards */
  clickable?: boolean;
  /** Padding preset: none (0), compact (12px), standard (24px) */
  padding?: CardPadding;
}

const paddingStyles: Record<CardPadding, string> = {
  none: '',
  compact: 'p-3',
  standard: 'p-6',
};

/**
 * Base Card component with border, subtle shadow, and optional hover effect.
 *
 * When `clickable` is true, adds a pointer cursor and elevated shadow on hover.
 */
export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ clickable = false, padding = 'standard', className, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'border-border bg-surface-card shadow-card rounded-lg border',
          paddingStyles[padding],
          clickable && 'hover:shadow-card-hover cursor-pointer transition-shadow duration-150',
          className,
        )}
        {...props}
      >
        {children}
      </div>
    );
  },
);

Card.displayName = 'Card';
