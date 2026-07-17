'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/hooks/use-auth';
import { AdminHeader } from '@/components/admin/admin-header';
import { AdminSidebar } from '@/components/admin/admin-sidebar';
import { MobileNav } from '@/components/layout/mobile-nav';
import { DashboardSkeleton } from '@/components/ui/skeleton';

/* -----------------------------------------------------------------
 * Admin Layout Shell
 * Sprint: S5.01 — Admin Layout & Auth
 *
 * Dedicated shell for admin users with admin-only nav,
 * header context, and "Back to App" path.
 * ----------------------------------------------------------------- */

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isLoading, isAuthenticated, profile } = useAuth();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      router.replace('/login');
      return;
    }

    const isAdminUser = profile?.role === 'admin' && profile?.status === 'active';
    if (!isAdminUser) {
      router.replace('/dashboard');
    }
  }, [isAuthenticated, isLoading, profile?.role, profile?.status, router]);

  const isAdminUser = profile?.role === 'admin' && profile?.status === 'active';

  if (isLoading || !isAdminUser) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex flex-1">
        <aside className="border-border bg-surface-card hidden w-60 shrink-0 border-r lg:block">
          <AdminSidebar />
        </aside>

        <MobileNav isOpen={mobileNavOpen} onClose={() => setMobileNavOpen(false)}>
          <AdminSidebar onNavigate={() => setMobileNavOpen(false)} />
        </MobileNav>

        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-300 p-6">
            <AdminHeader onMenuToggle={() => setMobileNavOpen(true)} />
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
