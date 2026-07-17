'use client';

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * Dropdown Component (compound)
 * Reference: 09-UI-UX-SPECIFICATION.md Section 5
 * Sprint: S1.08 — Dashboard Shell
 * ----------------------------------------------------------------- */

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

interface DropdownContextValue {
  isOpen: boolean;
  toggle: () => void;
  close: () => void;
}

const DropdownContext = createContext<DropdownContextValue | undefined>(undefined);

function useDropdown(): DropdownContextValue {
  const ctx = useContext(DropdownContext);
  if (!ctx) {
    throw new Error('Dropdown compound components must be used inside <Dropdown>.');
  }
  return ctx;
}

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------

export interface DropdownProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

/**
 * Compound dropdown menu.
 *
 * @example
 *   <Dropdown>
 *     <DropdownTrigger>Open</DropdownTrigger>
 *     <DropdownMenu>
 *       <DropdownItem onClick={…}>Edit</DropdownItem>
 *       <DropdownDivider />
 *       <DropdownItem variant="danger" onClick={…}>Delete</DropdownItem>
 *     </DropdownMenu>
 *   </Dropdown>
 */
export function Dropdown({ children, className, ...props }: DropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const toggle = useCallback(() => setIsOpen((prev) => !prev), []);
  const close = useCallback(() => setIsOpen(false), []);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleEscapeKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsOpen(false);
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, [isOpen]);

  return (
    <DropdownContext.Provider value={{ isOpen, toggle, close }}>
      <div ref={rootRef} className={cn('relative inline-block', className)} {...props}>
        {children}
      </div>
    </DropdownContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Trigger
// ---------------------------------------------------------------------------

export type DropdownTriggerProps = ButtonHTMLAttributes<HTMLButtonElement>;

export const DropdownTrigger = forwardRef<HTMLButtonElement, DropdownTriggerProps>(
  ({ children, className, ...props }, ref) => {
    const { isOpen, toggle } = useDropdown();

    return (
      <button
        ref={ref}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={toggle}
        className={cn('cursor-pointer', className)}
        {...props}
      >
        {children}
      </button>
    );
  },
);

DropdownTrigger.displayName = 'DropdownTrigger';

// ---------------------------------------------------------------------------
// Menu (popover panel)
// ---------------------------------------------------------------------------

export type DropdownAlign = 'left' | 'right';

export interface DropdownMenuProps extends HTMLAttributes<HTMLDivElement> {
  /** Alignment relative to trigger */
  align?: DropdownAlign;
}

export function DropdownMenu({
  align = 'right',
  children,
  className,
  ...props
}: DropdownMenuProps) {
  const { isOpen } = useDropdown();

  if (!isOpen) return null;

  return (
    <div
      role="menu"
      className={cn(
        'border-border bg-surface-card shadow-elevated absolute top-full z-50 mt-1 min-w-[200px] rounded-lg border py-1',
        'animate-in fade-in slide-in-from-top-1 duration-150',
        align === 'right' ? 'right-0' : 'left-0',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Item
// ---------------------------------------------------------------------------

export type DropdownItemVariant = 'default' | 'danger';

export interface DropdownItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual variant */
  variant?: DropdownItemVariant;
}

const itemVariantStyles: Record<DropdownItemVariant, string> = {
  default: 'text-foreground hover:bg-surface-elevated focus-visible:bg-surface-elevated',
  danger: 'text-error hover:bg-error/5 focus-visible:bg-error/5',
};

export const DropdownItem = forwardRef<HTMLButtonElement, DropdownItemProps>(
  ({ variant = 'default', children, className, onClick, ...props }, ref) => {
    const { close } = useDropdown();

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      close();
    };

    return (
      <button
        ref={ref}
        role="menuitem"
        type="button"
        onClick={handleClick}
        className={cn(
          'text-body-sm flex w-full items-center gap-2 px-3 py-2 transition-colors outline-none',
          itemVariantStyles[variant],
          className,
        )}
        {...props}
      >
        {children}
      </button>
    );
  },
);

DropdownItem.displayName = 'DropdownItem';

// ---------------------------------------------------------------------------
// Label (non-interactive, e.g. "Signed in as...")
// ---------------------------------------------------------------------------

export type DropdownLabelProps = HTMLAttributes<HTMLDivElement>;

export function DropdownLabel({ children, className, ...props }: DropdownLabelProps) {
  return (
    <div className={cn('text-caption text-foreground-muted px-3 py-2', className)} {...props}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Divider
// ---------------------------------------------------------------------------

export function DropdownDivider({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div role="separator" className={cn('bg-border my-1 h-px', className)} {...props} />;
}
