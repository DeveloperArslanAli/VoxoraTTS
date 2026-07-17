'use client';

import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * Skeleton Component (loading placeholder)
 * Reference: 09-UI-UX-SPECIFICATION.md — Loading states
 * Sprint: S1.08 — Dashboard Shell
 * ----------------------------------------------------------------- */

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /** Render a circle (avatar placeholder) */
  circle?: boolean;
}

/**
 * Animated shimmer placeholder used while content is loading.
 *
 * Set width/height via className (e.g. `className="h-4 w-32"`).
 * Use `circle` for avatar-shaped placeholders.
 */
export const Skeleton = forwardRef<HTMLDivElement, SkeletonProps>(
  ({ circle = false, className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        aria-hidden="true"
        className={cn(
          'bg-surface-elevated animate-pulse',
          circle ? 'rounded-full' : 'rounded-md',
          className,
        )}
        {...props}
      />
    );
  },
);

Skeleton.displayName = 'Skeleton';

// ---------------------------------------------------------------------------
// Pre-built skeleton compositions
// ---------------------------------------------------------------------------

/**
 * Sidebar skeleton — shimmer placeholders matching sidebar nav items.
 */
export function SidebarSkeleton() {
  return (
    <div className="flex flex-col gap-2 p-4" aria-label="Loading navigation">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2">
          <Skeleton circle className="h-5 w-5" />
          <Skeleton className="h-4 w-24" />
        </div>
      ))}
      <div className="bg-border my-3 h-px" />
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={`admin-${i}`} className="flex items-center gap-3 px-3 py-2">
          <Skeleton circle className="h-5 w-5" />
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

/**
 * TopBar skeleton — shimmer placeholders matching the header.
 */
export function TopBarSkeleton() {
  return (
    <div
      className="border-border bg-surface-card flex h-16 items-center justify-between border-b px-4 lg:px-6"
      aria-label="Loading header"
    >
      {/* Logo area */}
      <div className="flex items-center gap-3">
        <Skeleton className="h-8 w-8" circle />
        <Skeleton className="h-5 w-20" />
      </div>

      {/* Right side */}
      <div className="flex items-center gap-3">
        <Skeleton className="rounded-pill h-6 w-24" />
        <Skeleton className="h-9 w-9" circle />
      </div>
    </div>
  );
}

/**
 * Full page skeleton — header + sidebar + content area.
 */
export function DashboardSkeleton() {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBarSkeleton />
      <div className="flex flex-1">
        <aside className="border-border bg-surface-card hidden w-60 border-r lg:block">
          <SidebarSkeleton />
        </aside>
        <main className="flex-1 p-6">
          <Skeleton className="mb-4 h-8 w-48" />
          <Skeleton className="mb-3 h-4 w-72" />
          <Skeleton className="h-4 w-56" />
        </main>
      </div>
    </div>
  );
}
