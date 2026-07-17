'use client';

/**
 * Toast Notification Component
 *
 * Lightweight, accessible toast system using a context provider.
 * Supports success, error, and info variants with auto-dismiss.
 *
 * Usage:
 *   1. Wrap app in <ToastProvider> (root layout)
 *   2. Call useToast().toast({ title, variant }) from any client component
 *
 * Sprint: S1.09 — Profile Management
 * @see docs/09-UI-UX-SPECIFICATION.md Section 5
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ToastVariant = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

export interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  /** Duration in milliseconds before auto-dismiss. Default: 4000 */
  duration?: number;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const variantStyles: Record<ToastVariant, string> = {
  success: 'border-success bg-success/10 text-success',
  error: 'border-error bg-error/10 text-error',
  info: 'border-primary bg-primary/10 text-primary',
};

// ---------------------------------------------------------------------------
// Single Toast
// ---------------------------------------------------------------------------

interface ToastItemProps {
  toast: ToastMessage;
  onDismiss: (id: string) => void;
}

function ToastItem({ toast, onDismiss }: ToastItemProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'shadow-elevated pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border p-4',
        'animate-in slide-in-from-top-2 fade-in duration-200',
        'bg-surface-card',
        variantStyles[toast.variant],
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-semibold">{toast.title}</p>
        {toast.description && (
          <p className="text-caption text-foreground-muted mt-1">{toast.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="shrink-0 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100"
        aria-label="Dismiss notification"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

interface ToastProviderProps {
  children: ReactNode;
}

export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (options: ToastOptions) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const message: ToastMessage = {
        id,
        title: options.title,
        description: options.description,
        variant: options.variant ?? 'info',
      };

      setToasts((prev) => [...prev, message]);

      // Auto-dismiss
      const duration = options.duration ?? 4000;
      setTimeout(() => dismiss(id), duration);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Toast container — fixed top-right */}
      {toasts.length > 0 && (
        <div
          className="pointer-events-none fixed top-4 right-4 z-[100] flex flex-col gap-2"
          aria-label="Notifications"
        >
          {toasts.map((t) => (
            <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Access the toast notification function.
 * Must be rendered inside a <ToastProvider>.
 *
 * @example
 *   const { toast } = useToast();
 *   toast({ title: 'Profile saved!', variant: 'success' });
 */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a <ToastProvider>.');
  }
  return context;
}
