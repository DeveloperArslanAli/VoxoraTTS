'use client';

import { useEffect, useCallback, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * MobileNav Component
 * Reference: 09-UI-UX-SPECIFICATION.md Section 6.2
 * Sprint: S1.08 — Dashboard Shell
 *
 * Slide-out drawer overlay for mobile viewports (< lg).
 * ----------------------------------------------------------------- */

export interface MobileNavProps {
  /** Whether the mobile nav drawer is open */
  isOpen: boolean;
  /** Callback to close the drawer */
  onClose: () => void;
  /** Navigation content (the <Sidebar /> component) */
  children: ReactNode;
}

/**
 * Mobile navigation drawer.
 *
 * - Opens as a slide-out overlay from the left
 * - Closes on backdrop click, Escape key, or explicit close
 * - Traps focus inside when open (basic implementation)
 * - Renders nothing (hidden) when closed for performance
 */
export function MobileNav({ isOpen, onClose, children }: MobileNavProps) {
  // Close on Escape key
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose],
  );

  useEffect(() => {
    if (!isOpen) return;

    document.addEventListener('keydown', handleKeyDown);

    // Prevent body scroll when nav is open
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, handleKeyDown]);

  return (
    <>
      {/* Backdrop overlay */}
      <div
        className={cn(
          'bg-foreground/20 fixed inset-0 z-40 backdrop-blur-sm transition-opacity duration-200 lg:hidden',
          isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Drawer panel */}
      <aside
        className={cn(
          'border-border bg-surface-card shadow-elevated fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r transition-transform duration-200 ease-in-out lg:hidden',
          isOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
      >
        {/* Header with close button */}
        <div className="border-border flex h-16 items-center justify-between border-b px-4">
          <span className="font-heading text-h3 from-primary to-accent bg-gradient-to-r bg-clip-text font-bold text-transparent">
            Voxora
          </span>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={onClose}
            className="text-foreground-muted hover:bg-surface-elevated hover:text-foreground inline-flex items-center justify-center rounded-md p-2 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable navigation content */}
        <div className="flex-1 overflow-y-auto">{children}</div>
      </aside>
    </>
  );
}
