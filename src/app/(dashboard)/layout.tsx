'use client';

import { useState } from 'react';

import { useAuth } from '@/hooks/use-auth';
import { TopBar } from '@/components/layout/top-bar';
import { Sidebar } from '@/components/layout/sidebar';
import { MobileNav } from '@/components/layout/mobile-nav';
import { DashboardSkeleton } from '@/components/ui/skeleton';
import { LowBalanceWarning } from '@/components/features/token/low-balance-warning';

/* -----------------------------------------------------------------
 * Dashboard Layout Shell
 * Reference: 09-UI-UX-SPECIFICATION.md Section 6.1
 * Sprint: S1.08 — Dashboard Shell
 *
 * ┌──────────────────────────────────────────────┐
 * │  TopBar (64px)                                │
 * ├────────────┬─────────────────────────────────┤
 * │ Sidebar    │  Main Content Area               │
 * │ (240px)    │  {children}                      │
 * └────────────┴─────────────────────────────────┘
 * ----------------------------------------------------------------- */

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isLoading } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Show full-page skeleton while auth state is being resolved
  if (isLoading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* ---- Top Bar ---- */}
      <TopBar onMenuToggle={() => setMobileNavOpen(true)} />

      <div className="flex flex-1">
        {/* ---- Desktop Sidebar (hidden below lg) ---- */}
        <aside className="border-border bg-surface-card hidden w-60 shrink-0 border-r lg:block">
          <Sidebar />
        </aside>

        {/* ---- Mobile Navigation Drawer ---- */}
        <MobileNav isOpen={mobileNavOpen} onClose={() => setMobileNavOpen(false)}>
          <Sidebar onNavigate={() => setMobileNavOpen(false)} />
        </MobileNav>

        {/* ---- Main Content Area ---- */}
        <main className="flex-1 overflow-y-auto">
          <LowBalanceWarning />
          <div className="mx-auto max-w-[1200px] p-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
