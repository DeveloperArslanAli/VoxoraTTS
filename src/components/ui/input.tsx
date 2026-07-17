'use client';

import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * Input & Textarea Components
 * Reference: 09-UI-UX-SPECIFICATION.md Section 5.2
 * Sprint: S1.02 — Design System Foundation
 * ----------------------------------------------------------------- */

// ===== Shared styles =====

const baseInputStyles = [
  'w-full rounded-md border border-border bg-surface-card px-3 py-2',
  'text-body text-foreground font-body',
  'placeholder:text-foreground-muted',
  'transition-colors duration-150 outline-none',
  'focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/50',
].join(' ');

const errorInputStyles = 'border-error focus-visible:border-error focus-visible:ring-error/50';
const disabledInputStyles = 'cursor-not-allowed bg-disabled text-disabled-foreground';

// ===== Input =====

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Label text displayed above the input */
  label?: string;
  /** Helper text displayed below the input */
  helperText?: string;
  /** Error message — replaces helper text and shows error styling */
  error?: string;
}

/**
 * Standard text input with label, helper text, and error state.
 *
 * Accessibility: label linked via htmlFor, error linked via aria-describedby,
 * aria-invalid set on error.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, helperText, error, className, id, disabled, ...props }, ref) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const descriptionId = error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined;

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-body-sm text-foreground font-semibold">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={descriptionId}
          className={cn(
            baseInputStyles,
            'h-10',
            error && errorInputStyles,
            disabled && disabledInputStyles,
            className,
          )}
          {...props}
        />
        {error ? (
          <p id={`${inputId}-error`} className="text-caption text-error" role="alert">
            {error}
          </p>
        ) : helperText ? (
          <p id={`${inputId}-helper`} className="text-caption text-foreground-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = 'Input';

// ===== Textarea =====

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Label text displayed above the textarea */
  label?: string;
  /** Helper text displayed below the textarea */
  helperText?: string;
  /** Error message — replaces helper text and shows error styling */
  error?: string;
  /** Show a live character counter (requires maxLength) */
  showCount?: boolean;
}

/**
 * Textarea with optional label, helper text, error state, and character counter.
 */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      helperText,
      error,
      showCount = false,
      maxLength,
      className,
      id,
      disabled,
      onChange,
      ...props
    },
    ref,
  ) => {
    const autoId = useId();
    const textareaId = id ?? autoId;
    const descriptionId = error
      ? `${textareaId}-error`
      : helperText
        ? `${textareaId}-helper`
        : undefined;

    const [charCount, setCharCount] = useState(0);

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setCharCount(e.target.value.length);
      onChange?.(e);
    };

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={textareaId} className="text-body-sm text-foreground font-semibold">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          disabled={disabled}
          maxLength={maxLength}
          rows={4}
          aria-invalid={!!error}
          aria-describedby={descriptionId}
          onChange={handleChange}
          className={cn(
            baseInputStyles,
            'min-h-[120px] resize-y',
            error && errorInputStyles,
            disabled && disabledInputStyles,
            className,
          )}
          {...props}
        />
        <div className="flex items-center justify-between">
          {error ? (
            <p id={`${textareaId}-error`} className="text-caption text-error" role="alert">
              {error}
            </p>
          ) : helperText ? (
            <p id={`${textareaId}-helper`} className="text-caption text-foreground-muted">
              {helperText}
            </p>
          ) : (
            <span />
          )}
          {showCount && maxLength != null && (
            <span className="text-caption text-foreground-muted">
              {charCount}/{maxLength}
            </span>
          )}
        </div>
      </div>
    );
  },
);

Textarea.displayName = 'Textarea';
