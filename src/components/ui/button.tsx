'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * Button Component
 * Reference: 09-UI-UX-SPECIFICATION.md Section 5.1
 * Sprint: S1.02 — Design System Foundation
 * ----------------------------------------------------------------- */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual style variant */
  variant?: ButtonVariant;
  /** Size preset */
  size?: ButtonSize;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary: [
    'bg-primary text-on-primary shadow-button',
    'hover:bg-primary-light active:bg-primary-dark',
    'focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2',
  ].join(' '),

  secondary: [
    'bg-transparent text-primary border border-primary',
    'hover:bg-primary/5 active:bg-primary/10',
    'focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2',
  ].join(' '),

  ghost: [
    'bg-transparent text-foreground-secondary',
    'hover:bg-surface-elevated active:bg-surface-elevated/80',
    'focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2',
  ].join(' '),

  danger: [
    'bg-error text-on-danger shadow-button',
    'hover:bg-error/90 active:bg-error/80',
    'focus-visible:ring-2 focus-visible:ring-error/50 focus-visible:ring-offset-2',
  ].join(' '),
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-body-sm gap-1.5',
  md: 'h-10 px-4 text-body-sm gap-2',
  lg: 'h-12 px-6 text-body gap-2.5',
};

const disabledStyles =
  'bg-disabled text-disabled-foreground cursor-not-allowed shadow-none border-none';

/**
 * Base Button component.
 *
 * Variants: Primary, Secondary, Ghost, Danger.
 * Sizes: sm (32px), md (40px), lg (48px).
 * Disabled state overrides variant styling.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', className, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled}
        className={cn(
          'inline-flex items-center justify-center rounded-md font-semibold transition-colors duration-150 outline-none',
          disabled ? disabledStyles : variantStyles[variant],
          sizeStyles[size],
          className,
        )}
        {...props}
      >
        {children}
      </button>
    );
  },
);

Button.displayName = 'Button';
